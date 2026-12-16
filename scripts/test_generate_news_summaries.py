import importlib.util
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('summary', Path(__file__).with_name('generate-news-summaries.py'))
summary = importlib.util.module_from_spec(spec)
spec.loader.exec_module(summary)
URL='https://ge.globo.com/futebol/times/gremio/noticia/2026/12/16/atacante.ghtml'
TITLE='Grêmio negocia contratação de atacante'

class SummaryTests(unittest.TestCase):
    def test_equivalent_world_champion_wording_keeps_other_headline_guards(self):
        title='Jornal coloca campeão do Mundo pela Argentina no radar do Atlético-MG para 2027'
        visible=title.replace('campeão do Mundo','campeão mundial')
        paragraph='O jornal argentino colocou Nicolás Tagliafico, do Lyon, no radar do Atlético-MG para a próxima temporada. O interesse envolve também Independiente e River Plate. O defensor tem contrato até junho de 2027 com o time francês e pode assinar um pré-contrato no início do próximo ano.'
        html=f'<link rel="canonical" href="{URL}"><h1 class="content-head__title">{visible}</h1><p class="content-text__container">{paragraph}</p>'
        self.assertEqual(summary.extract_article(html.encode(),{'url':URL,'title':title})['title'],visible)
        for changed in [visible.replace('2027','2028'),visible.replace('coloca','não coloca'),visible.replace('Argentina','Brasil')]:
            with self.assertRaisesRegex(ValueError,'headline changed'):
                summary.extract_article(html.replace(visible,changed).encode(),{'url':URL,'title':title})

    def test_generated_timestamp_roundtrips_through_the_real_node_publisher(self):
        stamp=summary.generation_timestamp(datetime(2026,12,16,20,17,46,279294,tzinfo=timezone.utc))
        self.assertEqual(stamp,'2026-12-16T20:17:46.279Z')
        row={'url':URL,'paragraphs':['O clube iniciou conversas com o representante do atacante para avaliar uma possível chegada na próxima temporada. A negociação ainda depende das condições contratuais propostas entre as partes.','A diretoria continua analisando as alternativas disponíveis para o setor ofensivo antes de definir os próximos passos.'],'summaryMethod':summary.METHOD,'sourceTitle':TITLE,'sourcePublishedAt':'2026-12-16T19:00:00Z','sourceContentSha256':'a'*64,'modelId':summary.MODEL,'modelRevision':summary.REVISION,'generatedAt':stamp}
        script="const fs=require('node:fs');const row=JSON.parse(fs.readFileSync(0,'utf8'));const {mergeGeneratedEditorial,buildEdition}=require('./scripts/build-reading-edition.cjs');const news={version:1,maxItems:1800,updatedAt:row.sourcePublishedAt,items:[{id:row.url,url:row.url,title:row.sourceTitle,sourceId:'ge',topic:'futebol',region:'brasil',clubIds:['gremio'],publishedAt:row.sourcePublishedAt,sourceBrief:null}]};const base={version:1,updatedAt:row.sourcePublishedAt,items:[]};const edition=buildEdition(news,mergeGeneratedEditorial(base,{version:1,items:[row]},news));if(edition.items.length!==1||edition.items[0].generatedAt!==row.generatedAt||edition.updatedAt!==row.generatedAt)throw Error('producer/publisher timestamp mismatch');console.log(edition.updatedAt);"
        result=subprocess.run(['node','-e',script],input=json.dumps(row),text=True,capture_output=True,cwd=Path(__file__).resolve().parents[1],check=True)
        self.assertEqual(result.stdout.strip(),stamp)

    def test_reads_real_body_not_video_caption_or_related_links(self):
        p='O atacante conversa com a direção do Grêmio sobre a próxima temporada e ainda não assinou contrato. A negociação envolve as condições de salário e a duração do vínculo, enquanto a equipe avalia outras opções para o setor ofensivo em 2027. A proposta segue em análise pelas partes.'
        html=f'<link rel="canonical" href="{URL}"><h1 class="content-head__title">{TITLE}</h1><h2 class="content-head__subtitle">As partes ainda negociam.</h2><p>Legenda de outro vídeo</p><p class="content-text__container">{p}</p><p class="content-text__container">+ Leia também outras negociações realizadas pelo clube gaúcho em temporadas anteriores.</p>'
        row=summary.extract_article(html.encode(),{'url':URL,'title':TITLE})
        self.assertEqual(row['title'],TITLE)
        self.assertEqual(row['subtitle'],'As partes ainda negociam.')
        self.assertEqual(row['text'],p)
        self.assertEqual(row['paragraphCount'],1)
        self.assertNotIn('Legenda',row['text'])
        self.assertEqual(len(row['digest']),64)
        with self.assertRaises(ValueError):summary.extract_article(html.replace(URL,URL.replace('atacante','outro')).encode(),{'url':URL,'title':TITLE})

    def test_rejects_foreign_urls_and_unsafe_outputs(self):
        for value in [URL.replace('https:','http:'),URL.replace('ge.globo.com','evil.test'),URL+'?redirect=x']:
            with self.assertRaises(ValueError):summary.source_url(value)
        source={'title':TITLE,'subtitle':'O acordo não foi fechado.','text':'O Grêmio negocia com o atacante e a proposta segue em análise para 2027. ' * 10}
        for text in ['{}',json.dumps({'paragraphs':['Texto curto.']}),json.dumps({'paragraphs':['O Grêmio contratou Pelé em 2040. ' * 12]}),json.dumps({'paragraphs':['Carlinhos informou que o negócio já está fechado. ' * 8]})]:
            with self.assertRaises((ValueError,TypeError)):summary.validate_draft(text,source)

    def test_does_not_invent_plural_formal_offers_from_a_single_proposal(self):
        source={'title':'Atacante conversa com clubes','subtitle':'Há uma proposta formal.','text':'O jogador tem uma proposta do Vasco e conversa com o Grêmio sobre um retorno.'}
        draft={'paragraphs':['O jogador recebeu propostas do Vasco e do Grêmio e ainda não decidiu em qual equipe vai atuar na próxima temporada.','O atacante conversa com os representantes para avaliar o seu futuro e pretende anunciar a decisão depois de analisar as condições apresentadas.']}
        with self.assertRaisesRegex(ValueError,'formal offers'):summary.validate_draft(json.dumps(draft),source)

if __name__=='__main__':unittest.main()
