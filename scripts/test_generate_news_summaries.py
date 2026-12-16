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
    def test_semantic_verdict_is_strict_and_cannot_fail_open(self):
        summary.require_supported_claims(json.dumps({'reason':'Todos os fatos estão explícitos.','supported':True}))
        with self.assertRaises(summary.UnsupportedClaims):
            summary.require_supported_claims(json.dumps({'reason':'Atributo da pessoa errada.','supported':False}))
        try:
            summary.require_supported_claims('{}')
        except ValueError as error:
            self.assertNotIsInstance(error,summary.UnsupportedClaims)
        for verdict in [{'reason':'A origem foi atribuída à pessoa errada.','supported':False},{'reason':'ok','supported':'true'},{'supported':True},{'reason':'ok','supported':True,'skip':True}]:
            with self.assertRaises(ValueError):summary.require_supported_claims(json.dumps(verdict))

    def test_semantic_rejection_triggers_a_rewrite_with_the_same_verified_source(self):
        source,valid=self.repair_fixture()
        checks=[]
        def verify(paragraphs,used):
            checks.append(used['text'])
            if len(checks)==1:raise ValueError('semantic check rejected: pessoa errada')
        prompts=[]
        result=summary.repair_rejected_draft(valid,source,lambda p:(prompts.append(p) or valid),verify=verify)
        self.assertEqual(result['repairs'],1)
        self.assertIn('pessoa errada',prompts[0])
        self.assertEqual(checks[-1],source['repairText'])

    def test_numeric_increase_cannot_invert_the_same_unit(self):
        source={'title':'Botafogo negocia Danilo','subtitle':'Valores em negociação.','text':'O Botafogo pediu 25 milhões de euros. A proposta com jogadores é avaliada em 21 milhões de euros.'}
        draft={'paragraphs':['Botafogo eleva o valor de 25 milhões para 21 milhões de euros na negociação de Danilo.','O clube ainda depende da definição do técnico para avaliar as condições apresentadas.']}
        with self.assertRaisesRegex(ValueError,'numeric direction'):
            summary.validate_draft(json.dumps(draft),source)

    def test_private_fact_notes_use_only_source_numbers_and_never_become_a_published_record(self):
        source={'title':TITLE,'subtitle':'O acordo não foi fechado.','text':'O Grêmio negocia para 2027.','repairText':'O Grêmio negocia para 2027 e avalia um contrato.'}
        raw=json.dumps({'facts':['Grêmio negocia para 2027.','O acordo depende do contrato.']})
        notes=summary.validated_fact_notes(raw,source)
        self.assertIn('2027',notes)
        self.assertNotIn('summaryMethod',notes)
        with self.assertRaisesRegex(ValueError,'number absent'):
            summary.validated_fact_notes(raw.replace('2027','2050'),source)

    def test_private_fact_notes_reject_unexpected_fields_and_unsafe_shapes(self):
        source={'title':TITLE,'subtitle':'','text':'O Grêmio negocia para 2027.'}
        for value in [{'facts':['Um fato.']},{'facts':['Um fato.','Outro fato.'],'publish':True},{'facts':['<script>','Outro fato.']},{'facts':[None,'Outro fato.']}]:
            with self.assertRaises(ValueError):summary.validated_fact_notes(json.dumps(value),source)

    def repair_fixture(self):
        paragraphs=['O clube iniciou conversas com o representante do atacante para avaliar uma possível chegada na próxima temporada. A negociação ainda depende das condições contratuais propostas entre as partes.','A diretoria continua analisando as alternativas disponíveis para o setor ofensivo antes de definir os próximos passos.']
        source={'title':TITLE,'subtitle':'O acordo não foi fechado.','text':'O Grêmio negocia com o atacante e a proposta segue em análise para 2027.','repairText':'O Grêmio negocia com o atacante e a proposta segue em análise para 2027. A diretoria avalia opções e ainda conversa sobre condições contratuais.','paragraphCount':1,'repairParagraphCount':2}
        return source,json.dumps({'paragraphs':paragraphs},ensure_ascii=False)

    def test_approved_draft_never_calls_rewrite(self):
        source,valid=self.repair_fixture()
        result=summary.repair_rejected_draft(valid,source,lambda _:self.fail('approved draft must not be rewritten'))
        self.assertEqual(result['repairs'],0)
        self.assertEqual(result['paragraphs'],json.loads(valid)['paragraphs'])

    def test_short_draft_is_rewritten_with_reason_and_more_source_without_mutation(self):
        source,valid=self.repair_fixture()
        before=json.dumps(source,sort_keys=True)
        prompts,retries=[],[]
        def complete(prompt):
            prompts.append(prompt)
            return valid
        result=summary.repair_rejected_draft(json.dumps({'paragraphs':['Texto curto.']}),source,complete,on_retry=retries.append)
        self.assertEqual(result['repairs'],1)
        self.assertEqual(result['source']['text'],source['repairText'])
        self.assertEqual(result['source']['paragraphCount'],2)
        self.assertIn('summary length outside',prompts[0])
        self.assertIn('20 a 60 palavras',prompts[0])
        self.assertIn(source['repairText'],prompts[0])
        self.assertEqual(retries[0]['previousWords'],2)
        self.assertEqual(json.dumps(source,sort_keys=True),before)

    def test_each_rewrite_is_revalidated_and_a_second_repair_can_fix_new_false_number(self):
        source,valid=self.repair_fixture()
        unsafe=valid.replace('próxima temporada','temporada de 2050')
        outputs=iter([unsafe,valid])
        prompts=[]
        def complete(prompt):
            prompts.append(prompt)
            return next(outputs)
        result=summary.repair_rejected_draft('{}',source,complete)
        self.assertEqual(result['repairs'],2)
        self.assertIn('number absent from article',prompts[1])
        self.assertNotIn('2050',prompts[1],'A false fact from the rejected draft must not be fed back as model context')
        self.assertNotIn('2050',' '.join(result['paragraphs']))

    def test_offer_and_asking_price_must_have_explicit_club_subjects(self):
        source={'title':'Botafogo negocia Danilo com Palmeiras','subtitle':'O acordo não foi fechado.','text':'O Palmeiras fez oferta de 15 milhões de euros por Danilo. O Botafogo pede mais dinheiro e avalia Rômulo. O clube ainda precisa de um técnico.'}
        ambiguous={'paragraphs':['O Palmeiras apresentou uma proposta de 15 milhões de euros por Danilo, mas busca mais dinheiro. A negociação também envolve Rômulo.','A contratação ainda depende da avaliação das partes, e o Botafogo precisa definir o técnico antes de tomar uma decisão sobre o acordo.']}
        with self.assertRaisesRegex(ValueError,'ambiguous offer'):
            summary.validate_draft(json.dumps(ambiguous),source)
        explicit={**ambiguous,'paragraphs':[ambiguous['paragraphs'][0].replace('mas busca','mas o Botafogo busca'),ambiguous['paragraphs'][1]]}
        self.assertEqual(len(summary.validate_draft(json.dumps(explicit),source)),2)

    def test_summary_does_not_describe_waiting_for_uncertainty(self):
        source,_=self.repair_fixture()
        with self.assertRaisesRegex(ValueError,'unclear sentence'):
            summary.validate_draft(json.dumps({'paragraphs':['O clube aguarda indefinição sobre o técnico.']}),source)

    def test_short_complete_summary_is_accepted_without_padding(self):
        source={'title':'Inter anuncia executivos','subtitle':'Dois cargos definidos.','text':'O Inter anunciou a contratação de Júlio Rondinelli como diretor executivo de futebol. O clube também informou que a nova estrutura do departamento contará também com Rodrigo Weber, que assumirá a função de gerente de mercado.'}
        draft={'paragraphs':['O Inter nomeou Júlio Rondinelli como diretor executivo de futebol e Rodrigo Weber como gerente de mercado.','Ambos assumirão suas respectivas funções na estrutura do departamento de futebol do clube.']}
        words=len(' '.join(draft['paragraphs']).split())
        self.assertGreaterEqual(words,25)
        self.assertLess(words,40)
        self.assertEqual(len(summary.validate_draft(json.dumps(draft),source)),2)

    def test_generic_benefits_and_unreported_replacement_are_rejected(self):
        source={'title':'Inter anuncia executivos','subtitle':'Dois cargos definidos.','text':'O Inter anunciou Júlio Rondinelli como diretor executivo de futebol e Rodrigo Weber como gerente de mercado.'}
        first='O Inter contratou Júlio Rondinelli como diretor executivo de futebol, e o clube também nomeou Rodrigo Weber como gerente de mercado.'
        for extra in ['Rondinelli substitui um antigo executivo, enquanto Weber assume a função no clube.','A contratação está fortalecendo a estrutura e garantindo uma posição estratégica no clube.']:
            with self.assertRaises(ValueError):summary.validate_draft(json.dumps({'paragraphs':[first,extra]}),source)

    def test_an_agreed_exit_is_not_an_official_announcement_without_source_support(self):
        source={'title':'Grêmio acerta saída de dirigente','subtitle':'As partes trocam documentos.','text':'O Grêmio acertou a saída de um dirigente. O contrato ainda está em processo de rescisão, e o clube troca documentos para finalizar o desligamento.'}
        draft={'paragraphs':['O Grêmio oficializou a saída de um dirigente, cujo contrato ainda está em vigor e precisa passar pelos procedimentos de encerramento.','As partes trocam os documentos necessários para finalizar a rescisão do vínculo.']}
        with self.assertRaisesRegex(ValueError,'official announcement'):
            summary.validate_draft(json.dumps(draft),source)

    def test_unreported_start_time_is_removed_as_a_whole_modifier_not_a_cut_sentence(self):
        source={'title':'Inter anuncia executivos','subtitle':'Dois cargos definidos.','text':'O Inter anunciou a contratação de Júlio Rondinelli como diretor executivo de futebol. O clube também informou que contará com Rodrigo Weber, que assumirá a função de gerente de mercado.'}
        draft={'paragraphs':['O Inter nomeou Júlio Rondinelli como diretor executivo de futebol e Rodrigo Weber como gerente de mercado.','Ambos assumirão funções no departamento de futebol a partir de agora.']}
        paragraphs=summary.validate_draft(json.dumps(draft),source)
        self.assertEqual(paragraphs[1],'Ambos assumirão funções no departamento de futebol.')
        self.assertNotIn('a partir de agora',' '.join(paragraphs))

    def test_unsafe_rewrites_are_never_accepted_or_retried_without_bound(self):
        source,valid=self.repair_fixture()
        unsafe=valid.replace('próxima temporada','temporada de 2050')
        calls=[]
        def complete(prompt):
            calls.append(prompt)
            return unsafe
        with self.assertRaises(summary.RejectedSummary) as raised:
            summary.repair_rejected_draft('[]',source,complete)
        self.assertEqual(len(calls),2)
        self.assertEqual(raised.exception.repairs,2)
        self.assertEqual(raised.exception.raw,unsafe)
        self.assertIn('number absent',str(raised.exception))

    def test_deadline_leaves_rejected_text_pending_without_another_model_call(self):
        source,_=self.repair_fixture()
        with self.assertRaisesRegex(summary.RejectedSummary,'time budget'):
            summary.repair_rejected_draft('{}',source,lambda _:self.fail('no call after deadline'),deadline=100,clock=lambda:90)

    def test_rewrite_does_not_make_an_unfinished_paragraph_publishable(self):
        source,valid=self.repair_fixture()
        truncated=json.loads(valid)
        truncated['paragraphs'][-1]=truncated['paragraphs'][-1].removesuffix('.')
        with self.assertRaisesRegex(summary.RejectedSummary,'incomplete paragraph'):
            summary.repair_rejected_draft('{}',source,lambda _:json.dumps(truncated))

    def test_control_characters_rejected_by_node_are_repaired_before_packaging(self):
        source,valid=self.repair_fixture()
        invalid=json.loads(valid)
        invalid['paragraphs'][0]+='\n'
        with self.assertRaisesRegex(ValueError,'incomplete paragraph'):
            summary.validate_draft(json.dumps(invalid),source)
        result=summary.repair_rejected_draft(json.dumps(invalid),source,lambda _:valid)
        self.assertEqual(result['repairs'],1)
        self.assertNotIn('\n',result['paragraphs'][0])

    def test_repair_context_keeps_additional_whole_paragraphs_and_excludes_recommendations(self):
        first='O atacante conversa com a direção do Grêmio sobre a próxima temporada e ainda não assinou contrato. A negociação envolve as condições de salário e a duração do vínculo, enquanto a equipe avalia outras opções para o setor ofensivo em 2027.'
        more=['A diretoria ainda vai analisar as condições apresentadas pelo representante do atleta.','O clube terá uma nova reunião com o jogador para discutir o contrato.','A definição depende das conversas entre as partes e ainda não há anúncio oficial.']
        html=f'<link rel="canonical" href="{URL}"><h1 class="content-head__title">{TITLE}</h1>'+''.join(f'<p class="content-text__container">{p}</p>' for p in [first,*more])+ '<p class="content-text__container">+ Leia também outras negociações realizadas pelo clube gaúcho em temporadas anteriores.</p>'
        result=summary.extract_article(html.encode(),{'url':URL,'title':TITLE})
        self.assertEqual(result['paragraphCount'],3)
        self.assertEqual(result['repairParagraphCount'],4)
        self.assertTrue(result['repairText'].endswith(more[-1]))
        self.assertNotIn('Leia também',result['repairText'])
        self.assertLessEqual(len(result['repairText'].split()),260)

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
