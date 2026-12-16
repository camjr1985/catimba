import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('summary', Path(__file__).with_name('generate-news-summaries.py'))
summary = importlib.util.module_from_spec(spec)
spec.loader.exec_module(summary)
URL='https://ge.globo.com/futebol/times/gremio/noticia/2026/12/16/atacante.ghtml'
TITLE='Grêmio negocia contratação de atacante'

class SummaryTests(unittest.TestCase):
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

if __name__=='__main__':unittest.main()
