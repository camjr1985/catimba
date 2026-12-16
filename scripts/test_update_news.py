import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from xml.sax.saxutils import escape

spec = importlib.util.spec_from_file_location("update_news", Path(__file__).with_name("update-news.py"))
news = importlib.util.module_from_spec(spec)
spec.loader.exec_module(news)
NOW = datetime(2026, 11, 30, 12, tzinfo=timezone.utc)
GE, PAL = news.SOURCES


def rss(entries):
    return ("<rss><channel>" + "".join("<item><title>" + escape(title) + "</title><link>" + escape(url) +
            "</link><pubDate>" + escape(date) + "</pubDate></item>" for title, url, date in entries) + "</channel></rss>").encode()


def ge_item(number=1, topic="futebol", date="2026-11-30T10:00:00Z"):
    return news.item_from(f"Manchete verificada do {topic} {number}",
        f"https://ge.globo.com/futebol/times/{topic}/noticia/2026/11/30/noticia-{number}.ghtml", date, GE, NOW)


class NewsTests(unittest.TestCase):
    def test_completed_final_photo_is_bound_to_same_game_postgame_credit_and_year(self):
        now=datetime(2026,12,16,19,tzinfo=timezone.utc)
        url='https://ge.globo.com/futebol/futebol-internacional/copa-intercontinental/jogo/16-12-2026/parissaintgermain-sundowns.ghtml'
        item=news.item_from('PSG se sagra bicampeão mundial',url,'2026-12-16T18:32:30Z',GE,now)
        image='https://s2-ge.glbimg.com/signature/internal_photos/bs/2026/J/r/trophy.jpg'
        trans={'url':url,'title':item['title'],'sport':'FOOTBALL','period':{'id':'POS_JOGO'},'match':{'startDate':'2026-12-16','homeTeam':{'slug':'parissaintgermain'},'awayTeam':{'slug':'sundowns'}}}
        photo={'type':'backstage-photo','caption':'Marquinhos levanta a taça do bicampeonato mundial do PSG','rightsHolder':'Ibraheem Al Omari / Reuters','file':{'sizes':{'large_1024':{'landscape':{'url':image,'width':1024,'height':700}}}}}
        plays=[{'createdAt':'2026-12-16T18:32:30Z','period':{'id':'POS_JOGO'},'body':{'blocks':[{'data':photo}]}}]
        def page(t=trans,p=plays):return ('<html><head><link rel="canonical" href="'+url+'"></head><body><script>window.trv2 = {transmission: '+json.dumps(t)+', plays: Array.from('+json.dumps(p)+')};</script></body></html>').encode()
        self.assertEqual(news.article_image(page(),item),(image,'Ibraheem Al Omari / Reuters'))
        for field,value in [('url',url.replace('sundowns','other')),('title','Outro clube é campeão mundial'),('period',{'id':'PRIMEIRO_TEMPO'})]:
            self.assertEqual(news.article_image(page({**trans,field:value}),item),(None,None))
        for stamp in ['2025-12-16T18:32:30Z','2026-12-15T18:32:30Z']:
            self.assertEqual(news.article_image(page(p=[{**plays[0],'createdAt':stamp}]),item),(None,None))
        for change in [{'rightsHolder':''},{'caption':'Outro clube levanta a taça'},{'file':{'sizes':{'large_1024':{'landscape':{'url':image.replace('/2026/','/2025/'),'width':1024,'height':700}}}}}]:
            p=[{**plays[0],'body':{'blocks':[{'data':{**photo,**change}}]}}]
            self.assertEqual(news.article_image(page(p=p),item),(None,None))

    def test_editorial_subtitle_precedes_unrelated_video_caption_without_cutting(self):
        def feed(subtitle):
            return ('<rss xmlns:atom="http://www.w3.org/2005/Atom"><channel><item>'
                    '<title>Grêmio tenta contratar atacante do Santos</title>'
                    '<link>https://ge.globo.com/futebol/times/gremio/noticia/2026/11/30/atacante.ghtml</link>'
                    '<pubDate>2026-11-30T10:00:00Z</pubDate><atom:subtitle>' + escape(subtitle) + '</atom:subtitle>'
                    '<description>Diretor do Santos detalha obras no estádio.</description></item></channel></rss>').encode()
        subtitle = "Clube gaúcho conta com o treinador para convencer o atacante a trocar de equipe na próxima temporada"
        item = news.parse_source(feed(subtitle), GE, NOW)[0]
        self.assertEqual(item['sourceBrief'], subtitle + '.')
        self.assertNotIn('estádio', item['sourceBrief'])
        self.assertIsNone(news.parse_source(feed(' '.join(['palavra'] * 30)), GE, NOW)[0]['sourceBrief'])
        self.assertIsNone(news.parse_source(feed('Clube negocia com o'), GE, NOW)[0]['sourceBrief'])

    def test_completed_world_title_report_is_current_not_a_generic_live_preview(self):
        now = datetime(2026, 12, 16, 19, tzinfo=timezone.utc)
        url = "https://ge.globo.com/futebol/futebol-internacional/copa-intercontinental/jogo/16-12-2026/parissaintgermain-sundowns.ghtml"
        item = news.item_from("PSG domina Mamelodi e se sagra bicampeão mundial", url, "2026-12-16T18:32:30Z", GE, now, brief="Ferran Torres e Ndjantou marcam os gols do duelo com os sul-africanos")
        self.assertIsNotNone(item)
        self.assertIn("world-espn-160", item["clubIds"])
        self.assertEqual(news.priority_category(item, now), "world-title")
        self.assertIsNone(news.item_from("PSG x Mamelodi: onde assistir", url, "2026-12-16T18:32:30Z", GE, now))
        self.assertIsNone(news.item_from(item["title"], url.replace("16-12-2026", "31-02-2026"), item["publishedAt"], GE, now))
        self.assertIsNone(news.item_from(item["title"], url, "2026-12-15T18:32:30Z", GE, now))
        self.assertIsNone(news.priority_category({**item, "title":"Todos os campeões mundiais de clubes: com bi do PSG, veja lista"}, now))

    def test_rss_rejects_stale_future_missing_dates_and_foreign_hosts(self):
        good = "https://ge.globo.com/futebol/times/palmeiras/noticia/2026/11/30/titulo.ghtml"
        payload = rss([
            ("Palmeiras prepara próximo jogo", good, "Mon, 30 Nov 2026 09:00:00 -0300"),
            ("Notícia velha de futebol", good.replace("titulo", "velha"), "2026-11-20T12:00:00Z"),
            ("Notícia futura de futebol", good.replace("titulo", "futura"), "2026-12-01T12:00:00Z"),
            ("Notícia sem data válida", good.replace("titulo", "sem-data"), ""),
            ("Palmeiras em endereço falso", good.replace("ge.globo.com", "ge.globo.com.evil.test"), "2026-11-30T10:00:00Z"),
            ("Notícia de automobilismo", "https://ge.globo.com/motor/noticia/2026/11/30/f1.ghtml", "2026-11-30T10:00:00Z"),
        ])
        items = news.parse_source(payload, GE, NOW)
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["topic"], "palmeiras")
        self.assertEqual(items[0]["publishedAt"], "2026-11-30T12:00:00Z")
        self.assertEqual(items[1]["topic"], "esportes")

    def test_wordpress_uses_explicit_gmt_and_football_category(self):
        posts = [{"id": 1, "date_gmt": "2026-11-29T19:28:15", "title": {"rendered": "Verdão &amp; Flamengo: <b>próximo jogo</b>"},
                  "link": "https://www.palmeiras.com.br/noticias/proximo-jogo/?utm_source=x", "categories": [3056]}]
        items = news.parse_source(json.dumps(posts).encode(), PAL, NOW)
        self.assertEqual(items[0]["publishedAt"], "2026-11-29T19:28:15Z")
        self.assertEqual(items[0]["title"], "Verdão & Flamengo: próximo jogo")
        self.assertEqual(items[0]["url"], "https://palmeiras.com.br/noticias/proximo-jogo/")
        posts[0]["categories"] = [3057]
        self.assertEqual(news.parse_source(json.dumps(posts).encode(), PAL, NOW), [])

    def test_canonical_dedup_and_fresh_title_replace_saved_title(self):
        old = ge_item()
        old["url"] += "?utm_source=copy#fragment"
        data = {"version": 1, "items": [old], "sources": []}
        new = rss([("Manchete atualizada sobre futebol", old["url"], old["publishedAt"])])
        result = news.collect(data, lambda source: new if source["id"] == "ge" else b"[]", NOW)
        self.assertEqual(len(result["items"]), 1)
        self.assertEqual(result["items"][0]["title"], "Manchete atualizada sobre futebol")
        self.assertNotIn("?", result["items"][0]["url"])

    def test_outage_preserves_valid_items_and_last_success_without_leaking_errors(self):
        old = ge_item()
        previous = {"version": 1, "items": [old, {**old, "url": "https://evil.test/secret"}],
                    "sources": [{"id": "ge", "lastSuccessAt": "2026-11-30T09:00:00Z"}]}
        def unavailable(source):
            raise RuntimeError("private key or network details must never be published")
        result = news.collect(previous, unavailable, NOW)
        self.assertEqual(result["items"], [old])
        self.assertEqual(result["sources"][0]["lastSuccessAt"], "2026-11-30T09:00:00Z")
        self.assertNotIn("private key", json.dumps(result))
        self.assertTrue(all(source["error"] for source in result["sources"]))

    def test_limit_prevents_featured_team_from_dominating_other_sports(self):
        selected = news.select_items([ge_item(i, "palmeiras") for i in range(80)] + [ge_item(i) for i in range(80)])
        self.assertEqual(len(selected), 88)
        self.assertEqual((news.CLUB_ITEMS, news.GENERAL_ITEMS), (8, 80))
        self.assertEqual(sum(item["topic"] == "palmeiras" for item in selected), 8)
        self.assertEqual(len({item["id"] for item in selected}), 88)

    def test_allocation_fills_unused_slots_without_inventing_items(self):
        selected = news.select_items([ge_item(i) for i in range(90)] + [ge_item(200, "palmeiras")])
        self.assertEqual(len(selected), 81)
        self.assertEqual(sum(item["topic"] == "palmeiras" for item in selected), 1)
        self.assertEqual(news.select_items([]), [])

    def test_regions_and_non_football_sports_remain_available(self):
        base = "https://ge.globo.com"
        cases = [
            ("Brasileirão tem decisão nesta quarta-feira", "/futebol/times/flamengo/noticia/2026/11/30/jogo.ghtml", "brasil", "futebol"),
            ("River Plate prepara decisão da Libertadores", "/futebol/libertadores/noticia/2026/11/30/jogo.ghtml", "america-do-sul", "futebol"),
            ("Ferrari comemora pódio na Formula 1", "/motor/formula-1/noticia/2026/11/30/corrida.ghtml", "mundo", "esportes"),
            ("Superliga de vôlei inicia próxima rodada", "/volei/noticia/2026/11/30/rodada.ghtml", "brasil", "esportes"),
        ]
        for title, path, region, topic in cases:
            item = news.item_from(title, base + path, "2026-11-30T10:00:00Z", GE, NOW)
            self.assertEqual(item["region"], region)
            self.assertEqual(item["topic"], topic)

    def test_url_allowlist_rejects_credentials_non_https_and_different_publishers(self):
        path = "/futebol/times/palmeiras/noticia/2026/11/30/titulo.ghtml"
        for origin in ["http://ge.globo.com", "https://user:pass@ge.globo.com", "https://ge.globo.com:444", "javascript:"]:
            self.assertIsNone(news.canonical_url(origin + path, GE))
        self.assertIsNone(news.canonical_url("https://palmeiras.com.br/noticias/jogo/", GE))

    def test_malformed_or_entity_expanding_xml_is_an_outage_not_lost_history(self):
        old = ge_item()
        result = news.collect({"version": 1, "items": [old]}, lambda source: b'<!DOCTYPE rss [<!ENTITY x "x">]><rss/>', NOW)
        self.assertEqual(result["items"], [old])
        self.assertTrue(result["sources"][0]["error"])
        self.assertEqual(set(result), {"version", "updatedAt", "windowDays", "maxItems", "sources", "clubFeeds", "items"})

    def test_malformed_previous_data_does_not_block_a_fresh_collection(self):
        malformed = {"version": 1, "sources": [{"id": []}], "items": [{"sourceId": []}]}
        result = news.collect(malformed, lambda source: rss([]) if source["id"] == "ge" else b"[]", NOW)
        self.assertEqual(result["items"], [])
        self.assertTrue(all(source["error"] is None for source in result["sources"]))
        result = news.collect({"version": 1, "sources": None, "items": None}, lambda source: b"invalid", NOW)
        self.assertEqual(result["items"], [])

    def test_primary_rss_image_precedes_description_image_and_preserves_structured_credit(self):
        raw = '<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>Palmeiras prepara próximo jogo</title><link>https://ge.globo.com/futebol/times/palmeiras/noticia/2026/11/30/jogo.ghtml</link><pubDate>2026-11-30T10:00:00Z</pubDate><media:content medium="image" url="https://s2-ge.glbimg.com/main.jpg"/><media:credit>Fotógrafo / Agência</media:credit><description><![CDATA[<img src="https://s2-ge.glbimg.com/avatar.jpg" width="100" height="100">]]></description></item></channel></rss>'
        item = news.parse_source(raw.encode(), GE, NOW)[0]
        self.assertEqual(item["imageUrl"], "https://s2-ge.glbimg.com/main.jpg")
        self.assertEqual(item["imageCredit"], "Fotógrafo / Agência")
        fallback = raw.replace('<media:content medium="image" url="https://s2-ge.glbimg.com/main.jpg"/>', '').replace('width="100" height="100"', 'width="1024" height="576"').replace('avatar.jpg', 'description-main.jpg')
        item = news.parse_source(fallback.encode(), GE, NOW)[0]
        self.assertEqual(item["imageUrl"], "https://s2-ge.glbimg.com/description-main.jpg")
        small = fallback.replace('width="1024" height="576"', 'width="100" height="100"')
        self.assertIsNone(news.parse_source(small.encode(), GE, NOW)[0]["imageUrl"])

    def test_wordpress_requires_the_posts_featured_media_not_an_avatar_or_other_attachment(self):
        media = {"id": 10, "media_type": "image", "mime_type": "image/jpeg", "source_url": "https://www.palmeiras.com.br/wp-content/uploads/2026/11/main.jpg",
                 "media_details": {"width": 1500, "height": 844, "image_meta": {"credit": "CESAR GRECO"},
                                   "sizes": {"large": {"width": 1024, "height": 576, "source_url": "https://www.palmeiras.com.br/wp-content/uploads/2026/11/main-1024.jpg"}}},
                 "caption": {"rendered": "<p>Comemoração. (Foto: Cesar Greco/Palmeiras/by Canon)</p>"}}
        post = {"featured_media": 10, "_embedded": {"wp:featuredmedia": [media]}}
        image, credit = news.wordpress_image(post, PAL)
        self.assertEqual(image, "https://www.palmeiras.com.br/wp-content/uploads/2026/11/main-1024.jpg")
        self.assertEqual(credit, "Cesar Greco/Palmeiras/by Canon")
        for mutation in [{"id": 11}, {"media_type": "file"}, {"mime_type": "image/svg+xml"}, {"media_details": {"width": 100, "height": 100}}]:
            changed = {**post, "_embedded": {"wp:featuredmedia": [{**media, **mutation}]}}
            self.assertEqual(news.wordpress_image(changed, PAL), (None, None))

    def test_image_host_allowlist_rejects_lookalikes_ports_credentials_and_non_image_paths(self):
        for url in ["http://s2-ge.glbimg.com/photo.jpg", "https://s2-ge.glbimg.com.evil.test/photo.jpg", "https://user:pass@s2-ge.glbimg.com/photo.jpg", "https://s2-ge.glbimg.com:444/photo.jpg", "https://s2-ge.glbimg.com/file.svg", "javascript:alert(1)", "https://evil.test/photo.jpg"]:
            self.assertIsNone(news.image_url(url, GE))
        self.assertIsNone(news.image_url("https://www.palmeiras.com.br/avatar.jpg", PAL))
        self.assertIsNone(news.image_url("https://www.palmeiras.com.br/wp-content/uploads/photo.jpg", GE))
        self.assertEqual(news.image_url("https://s2-ge.glbimg.com/photo.jpg?quality=90#fragment", GE), "https://s2-ge.glbimg.com/photo.jpg?quality=90")

    def test_image_cache_survives_outage_and_missing_media_without_crossing_story_or_date(self):
        old = {**ge_item(), "imageUrl": "https://s2-ge.glbimg.com/main.jpg", "imageCredit": "Agência"}
        previous = {"version": 1, "items": [old]}
        def unavailable(source):
            raise RuntimeError("offline")
        result = news.collect(previous, unavailable, NOW)
        self.assertEqual(result["items"], [old])
        fresh = rss([(old["title"], old["url"], old["publishedAt"])])
        result = news.collect(previous, lambda source: fresh if source["id"] == "ge" else b"[]", NOW)
        self.assertEqual(result["items"][0]["imageUrl"], old["imageUrl"])
        self.assertEqual(result["items"][0]["imageCredit"], old["imageCredit"])
        result = news.collect(previous, unavailable, NOW + timedelta(days=8))
        self.assertEqual(result["items"], [])
        previous["items"][0]["imageUrl"] = "https://s2-ge.glbimg.com.evil.test/photo.jpg"
        result = news.collect(previous, unavailable, NOW)
        self.assertIsNone(result["items"][0]["imageUrl"])
        self.assertIsNone(result["items"][0]["imageCredit"])

    def test_every_covered_club_keeps_three_recent_stories_before_spare_slots(self):
        items = [ge_item(i) for i in range(100)]
        for club_id, path in news.CLUB_PATHS.items():
            for number in range(15):
                feed = {**GE, "clubId": club_id}
                item = news.item_from(f"Notícia do clube {club_id} {number}",
                    f"https://ge.globo.com/{path}noticia/2026/11/30/noticia-{number}.ghtml",
                    "2026-11-30T10:00:00Z", feed, NOW)
                self.assertEqual(item["clubIds"], [club_id])
                items.append(item)
        selected = news.select_items(items)
        self.assertEqual(len(selected), min(news.MAX_ITEMS, len(news.CLUB_PATHS) * news.CLUB_ITEMS + news.GENERAL_ITEMS))
        for club_id in news.CLUB_PATHS:
            self.assertGreaterEqual(sum(club_id in item["clubIds"] for item in selected), 3)
            self.assertLessEqual(sum(club_id in item["clubIds"] for item in selected), news.CLUB_ITEMS)
        self.assertEqual(sum(not item["clubIds"] for item in selected), news.GENERAL_ITEMS)

    def test_shared_catalogue_feed_coverage_includes_lower_divisions_and_northeast(self):
        by_id = {row["id"]: row for row in news.CLUB_CATALOG}
        self.assertGreaterEqual(len(by_id), 150)
        northeast_lower = [row for row in by_id.values() if row.get("region") == "nordeste" and row.get("division") in {"b", "c", "d"}]
        self.assertGreaterEqual(len(northeast_lower), 15)
        configured = {row["clubId"]: row for row in news.CLUB_FEEDS}
        for name in ("Ceará", "CRB", "Náutico", "Sport"):
            club = next(row for row in by_id.values() if row.get("name") == name)
            self.assertIn(club["id"], configured)
            self.assertEqual(configured[club["id"]]["feed"], club["newsFeed"])
            self.assertTrue(configured[club["id"]]["feed"].startswith("https://pox.globo.com/rss/ge/"))

    def test_expanded_catalogue_preserves_three_per_club_before_global_cap(self):
        items = [ge_item(number) for number in range(100)]
        for club_id in news.CLUB_IDS:
            for number in range(7):
                club_name = news.CLUB_BY_ID[club_id]['name']
                items.append(news.item_from(f"Publicação verificada do clube {club_name} {number}",
                    f"https://ge.globo.com/futebol/noticia/2026/11/30/{club_id}-{number}.ghtml",
                    "2026-11-30T10:00:00Z", GE, NOW, saved_clubs=[club_id]))
        selected = news.select_items(items)
        self.assertLessEqual(len(selected), news.MAX_ITEMS)
        self.assertEqual(sum(not item["clubIds"] for item in selected), news.GENERAL_ITEMS)
        for club_id in news.CLUB_IDS:
            self.assertGreaterEqual(sum(club_id in item["clubIds"] for item in selected), news.MIN_CLUB_ITEMS, club_id)

    def test_short_source_excerpt_is_bounded_and_never_keeps_html_or_article_body(self):
        brief = news.source_brief("<p>" + " ".join(f"palavra{i}" for i in range(100)) + "</p>")
        self.assertIsNone(brief, "an arbitrary truncated phrase is not a readable excerpt")
        self.assertEqual(news.source_brief("PSG 2 x 0 Mamelodi | Melhores momentos | Final\nO PSG venceu a final por dois gols. O clube conquistou seu segundo título mundial."), "O PSG venceu a final por dois gols. O clube conquistou seu segundo título mundial.")
        self.assertIsNone(news.source_brief("Uma oração interrompida porque o clube vai negociar com o"))
        item = news.item_from("Manchete verificada do clube", "https://ge.globo.com/futebol/times/palmeiras/noticia/2026/11/30/jogo.ghtml",
                              "2026-11-30T10:00:00Z", GE, NOW, brief="<p>Trecho curto da fonte.</p>", author="<b>Redação ge</b>")
        self.assertEqual(item["sourceBrief"], "Trecho curto da fonte.")
        self.assertEqual(item["author"], "Redação ge")

    def test_feed_membership_merges_with_story_path_and_survives_outage(self):
        url = "https://ge.globo.com/futebol/brasileirao-serie-a/noticia/2026/11/30/proximo-jogo.ghtml"
        payload = rss([("Flamengo x Santos: confronto vale vaga para o próximo torneio", url, "2026-11-30T10:00:00Z")])
        feeds = [source for source in news.CLUB_FEEDS if source["clubId"] in {"flamengo", "santos"}]
        def fetcher(source):
            return payload if source.get("clubId") else rss([]) if source["id"] == "ge" else b"[]"
        collected = news.collect(None, fetcher, NOW, club_feeds=feeds)
        self.assertEqual(len(collected["items"]), 1)
        self.assertEqual(collected["items"][0]["clubIds"], ["flamengo", "santos"])
        self.assertTrue(all(row["available"] for row in collected["clubFeeds"]))
        def unavailable(source):
            raise RuntimeError("offline")
        preserved = news.collect(collected, unavailable, NOW, club_feeds=feeds)
        self.assertEqual(preserved["items"], collected["items"])
        self.assertFalse(any(row["available"] for row in preserved["clubFeeds"]))

    def test_club_membership_is_not_inferred_from_ambiguous_title_words(self):
        item = news.item_from("Santos e Internacional são nomes na notícia genérica",
            "https://ge.globo.com/futebol/noticia/2026/11/30/futebol.ghtml",
            "2026-11-30T10:00:00Z", GE, NOW)
        self.assertEqual(item["clubIds"], [])
        safe = news.item_from(item["title"], item["url"], item["publishedAt"], GE, NOW,
                             saved_clubs=["flamengo", "invalid", {}, "santos"])
        self.assertEqual(safe["clubIds"], ["santos"], 'A saved tag absent from the headline cannot add Flamengo')

    def test_broad_league_tags_and_ex_club_stories_do_not_leak_into_club_filters(self):
        broad = news.item_from('Classificação do segundo turno: Cruzeiro seguido de Flamengo e Santos',
            'https://ge.globo.com/gato-mestre/noticia/2026/11/30/classificacao.ghtml', '2026-11-30T10:00:00Z', GE, NOW,
            saved_clubs=list(news.CLUB_PATHS)[:20])
        self.assertEqual(broad['clubIds'], [])
        flamengo = next(source for source in news.CLUB_FEEDS if source['clubId'] == 'flamengo')
        former = news.item_from('João Gomes, ex-Flamengo, marca na Premier League',
            'https://ge.globo.com/futebol/futebol-internacional/noticia/2026/11/30/jogo.ghtml', '2026-11-30T10:00:00Z', flamengo, NOW,
            saved_clubs=['flamengo'])
        self.assertEqual(former['clubIds'], [])
        santos = news.item_from('Santos prepara seu próximo jogo',
            'https://ge.globo.com/sp/santos-e-regiao/futebol/times/santos/noticia/2026/11/30/jogo.ghtml', '2026-11-30T10:00:00Z', GE, NOW,
            saved_clubs=['santos', 'flamengo'])
        self.assertEqual(santos['clubIds'], ['santos'])

    def test_cross_feed_union_is_revalidated_and_general_story_stays_available(self):
        broad_url = 'https://ge.globo.com/gato-mestre/noticia/2026/11/30/returno.ghtml'
        story = news.item_from('Cruzeiro, Flamengo e Santos lideram o returno', broad_url, '2026-11-30T10:00:00Z', GE, NOW)
        selected = news.select_items([{**story, 'clubIds':[club]} for club in ['cruzeiro', 'flamengo', 'santos']])
        self.assertEqual(len(selected), 1)
        self.assertEqual(selected[0]['clubIds'], [])

    def test_world_clubs_use_strong_scope_and_stay_in_general_regional_allocation(self):
        self.assertGreater(len(news.WORLD_CLUB_CATALOG), 100)
        item = news.item_from('Manchester City enfrenta o Real Madrid',
            'https://ge.globo.com/futebol/futebol-internacional/noticia/2026/11/30/jogo.ghtml', '2026-11-30T10:00:00Z', GE, NOW)
        self.assertEqual(set(item['clubIds']), {'world-espn-382', 'world-espn-86'})
        selected = news.select_items([item])
        self.assertEqual(len(selected), 1)
        self.assertEqual(selected[0]['clubIds'], item['clubIds'], 'World tags cannot remove a story from general quota')
        juventus = news.CLUB_BY_ID['ge-301']
        brazil = news.item_from('Juventus confirma treinamento', juventus['newsUrl'] + 'noticia/2026/11/30/jogo.ghtml', '2026-11-30T10:00:00Z', GE, NOW, saved_clubs=['world-espn-111'])
        self.assertEqual(brazil['clubIds'], ['ge-301'])

    def test_world_tags_reject_ex_club_conflicting_qualifier_and_short_alias(self):
        url = 'https://ge.globo.com/futebol/futebol-internacional/noticia/2026/11/30/jogo.ghtml'
        for title, expected in [('Mercado: Juventus prepara contratação', 'world-espn-111'), ('Champions: Barcelona prepara o próximo jogo', 'world-espn-83'), ('Veja como Juventus chegou à decisão', 'world-espn-111'), ('Como Juventus chegou à decisão', 'world-espn-111')]:
            item = news.item_from(title, url, '2026-11-30T10:00:00Z', GE, NOW)
            self.assertEqual(item['clubIds'], [expected], title)
        como = news.item_from('Como vence Juventus', url, '2026-11-30T10:00:00Z', GE, NOW, saved_clubs=['world-espn-2572'])
        self.assertEqual(set(como['clubIds']), {'world-espn-2572', 'world-espn-111'})
        question = news.item_from('Como Juventus chegou à decisão', url, '2026-11-30T10:00:00Z', GE, NOW, saved_clubs=['world-espn-2572'])
        self.assertEqual(question['clubIds'], ['world-espn-111'])
        for title in ['Ex-Real Madrid, atacante marca no exterior', 'Barcelona de Guayaquil confirma contratação', 'City enfrenta United', 'Everton Ribeiro fala sobre a rodada']:
            item = news.item_from(title, url, '2026-11-30T10:00:00Z', GE, NOW)
            self.assertEqual(item['clubIds'], [], title)
        player = news.item_from('Enner Valencia marca, e Boca Juniors vence', url, '2026-11-30T10:00:00Z', GE, NOW)
        self.assertEqual(player['clubIds'], ['world-espn-5'])

    def test_only_verified_uppercase_psg_alias_is_an_exception(self):
        url = 'https://ge.globo.com/futebol/futebol-internacional/noticia/2026/11/30/jogo.ghtml'
        item = news.item_from('PSG anuncia os relacionados', url, '2026-11-30T10:00:00Z', GE, NOW)
        self.assertEqual(item['clubIds'], ['world-espn-160'])
        for title in ['psg anuncia os relacionados', 'Ex-PSG, atacante marca no exterior', 'PSG-SP confirma treinamento']:
            item = news.item_from(title, url, '2026-11-30T10:00:00Z', GE, NOW)
            self.assertEqual(item['clubIds'], [], title)

    def test_editorial_football_feeds_keep_the_reviewed_publisher_and_schema(self):
        feeds = {source["feed"] for source in news.EDITORIAL_FEEDS}
        self.assertIn("https://pox.globo.com/rss/ge/futebol/", feeds)
        self.assertIn("https://pox.globo.com/rss/ge/futebol/brasileirao-serie-a/", feeds)
        self.assertIn("https://pox.globo.com/rss/ge/futebol/futebol-internacional/", feeds)
        self.assertIn("https://pox.globo.com/rss/ge/futebol/libertadores/", feeds)
        self.assertNotIn("https://pox.globo.com/rss/ge/futebol-internacional/", feeds)
        for source in news.EDITORIAL_FEEDS:
            self.assertEqual(source["id"], "ge")
            self.assertEqual(source["hosts"], GE["hosts"])
            self.assertEqual(source["kind"], "rss")

    def test_national_and_world_football_are_classified_from_publisher_paths(self):
        cases = [
            ("Argentino troca de equipe e se aproxima de clube brasileiro", "/futebol/futebol-internacional/noticia/2026/11/30/transferencia.ghtml", "mundo"),
            ("Gato Mestre apresenta os acertos da rodada", "/gato-mestre/noticia/2026/11/30/palpites.ghtml", "brasil"),
            ("Final continental tem novos detalhes", "/futebol/libertadores/noticia/2026/11/30/final.ghtml", "america-do-sul"),
        ]
        for title, path, region in cases:
            item = news.item_from(title, "https://ge.globo.com" + path, "2026-11-30T10:00:00Z", GE, NOW)
            self.assertEqual((item["region"], item["topic"]), (region, "futebol"))

    def test_general_region_quotas_reserve_football_without_removing_other_sports(self):
        paths = {"brasil": ("futebol/brasileirao-serie-a", "volei"),
                 "america-do-sul": ("futebol/libertadores", "atletismo/conmebol"),
                 "mundo": ("futebol/futebol-internacional", "motor/formula-1")}
        items = []
        for region, (football_path, sports_path) in paths.items():
            for number in range(35):
                for path, date in ((football_path, "2026-11-29T10:00:00Z"), (sports_path, "2026-11-30T10:00:00Z")):
                    items.append(news.item_from(f"Manchete esportiva verificada {region} {number}",
                        f"https://ge.globo.com/{path}/noticia/2026/11/30/noticia-{number}.ghtml", date, GE, NOW))
        selected = news.select_items(items)
        self.assertEqual(len(selected), news.GENERAL_ITEMS)
        for region, quota, football_minimum in news.GENERAL_REGION_QUOTAS:
            regional = [item for item in selected if item["region"] == region]
            self.assertEqual(len(regional), quota)
            self.assertEqual(sum(item["topic"] == "futebol" for item in regional), football_minimum)
            self.assertEqual(sum(item["topic"] == "esportes" for item in regional), quota - football_minimum)

    def test_sparse_football_does_not_leave_empty_region_slots(self):
        items = [news.item_from(f"Notícia recente de automobilismo {number}",
                 f"https://ge.globo.com/motor/formula-1/noticia/2026/11/30/corrida-{number}.ghtml",
                 "2026-11-30T10:00:00Z", GE, NOW) for number in range(100)]
        football = news.item_from("Campeonato internacional tem novo líder",
                    "https://ge.globo.com/futebol/futebol-internacional/noticia/2026/11/30/lider.ghtml",
                    "2026-11-29T10:00:00Z", GE, NOW)
        selected = news.select_items([*items, football])
        self.assertEqual(len(selected), news.GENERAL_ITEMS)
        self.assertIn(football["id"], {item["id"] for item in selected})

    def test_sparse_regions_fill_unused_slots_with_available_football_first(self):
        items = []
        for path in ("futebol/brasileirao-serie-a", "futebol/futebol-internacional", "volei", "motor/formula-1"):
            for number in range(60):
                items.append(news.item_from(f"Manchete esportiva verificada {number}",
                    f"https://ge.globo.com/{path}/noticia/2026/11/30/rodada-{number}.ghtml",
                    "2026-11-29T10:00:00Z" if "futebol" in path else "2026-11-30T10:00:00Z", GE, NOW))
        selected = news.select_items(items)
        self.assertEqual(len(selected), news.GENERAL_ITEMS)
        self.assertEqual(sum(item["topic"] == "futebol" for item in selected), 60)
        self.assertEqual(sum(item["topic"] == "esportes" for item in selected), 20)

    def test_extra_editorial_feeds_deduplicate_and_survive_partial_outage(self):
        domestic_url = "https://ge.globo.com/futebol/brasileirao-serie-a/noticia/2026/11/30/rodada.ghtml"
        world_url = "https://ge.globo.com/futebol/futebol-internacional/noticia/2026/11/30/campeonato.ghtml"
        domestic = rss([("Brasileirão entra na rodada decisiva", domestic_url, "2026-11-30T10:00:00Z")])
        world = rss([("Futebol internacional tem novo líder", world_url, "2026-11-30T10:00:00Z")])
        def fetcher(source):
            if source["id"] == "palmeiras":
                return b"[]"
            if source["feed"].endswith("futebol/libertadores/"):
                raise RuntimeError("network secret must not escape")
            return world if source["feed"].endswith("futebol/futebol-internacional/") else domestic
        collected = news.collect(None, fetcher, NOW)
        self.assertEqual(len(collected["items"]), 2)
        self.assertEqual({(item["region"], item["topic"]) for item in collected["items"]}, {("brasil", "futebol"), ("mundo", "futebol")})
        self.assertEqual([source["id"] for source in collected["sources"]], ["ge", "palmeiras"])
        self.assertEqual(collected["sources"][0]["lastSuccessAt"], "2026-11-30T12:00:00Z")
        self.assertIn("Parte dos feeds", collected["sources"][0]["error"])
        self.assertNotIn("network secret", json.dumps(collected))
        self.assertEqual(set(collected), {"version", "updatedAt", "windowDays", "maxItems", "sources", "clubFeeds", "items"})
        def unavailable(source):
            raise RuntimeError("offline")
        preserved = news.collect(collected, unavailable, NOW)
        self.assertEqual(preserved["items"], collected["items"])
        self.assertEqual(preserved["sources"][0]["lastSuccessAt"], collected["sources"][0]["lastSuccessAt"])


def priority_item(number, title, *, club="flamengo", cup=False, date="2026-11-30T10:00:00Z"):
    path = "futebol/copa-do-brasil/" if cup else news.CLUB_PATHS.get(club, "futebol/")
    return news.item_from(title, f"https://ge.globo.com/{path}noticia/2026/11/30/priority-{number}.ghtml", date, GE, NOW)


def article_html(item, *, image="https://s2-ge.glbimg.com/photos/final.jpg", caption="Equipe comemora — Foto: Fotógrafo / Agência", description="Final da Copa do Brasil terá os dois clubes em campo no domingo.", structured=None, canonical=None, title=None, published=None, figure_image=None):
    attr = lambda value: escape(str(value), {'"': "&quot;"})
    title = title or item["title"]
    published = published or item["publishedAt"]
    ld = f'<script type="application/ld+json">{json.dumps(structured)}</script>' if structured is not None else ""
    return ('<html><head><link rel="canonical" href="' + attr(canonical or item["url"]) + '">'
            '<meta property="og:title" content="' + attr(title + " | Ge") + '">'
            '<meta property="og:description" content="' + attr(description) + '">'
            '<meta property="og:image" content="' + attr(image) + '">'
            '<meta itemprop="datePublished" content="' + attr(published) + '">' + ld + '</head><body>'
            '<h1 class="content-head__title">' + escape(title) + '</h1>'
            '<div itemscope itemtype="https://schema.org/VideoObject"><meta itemprop="datePublished" content="2020-01-01T10:00:00Z"></div>'
            '<figure><img src="' + attr(figure_image or image) + '"><figcaption>' + escape(caption) + '</figcaption></figure>'
            '<p>Article body must never become a summary, credit or stored field.</p></body></html>').encode()


class PostroundTests(unittest.TestCase):
    def test_cup_topic_feed_is_configured_without_new_publisher(self):
        self.assertIn("https://pox.globo.com/rss/ge/futebol/copa-do-brasil/", [row["feed"] for row in news.EDITORIAL_FEEDS])
        self.assertEqual({row["id"] for row in news.EDITORIAL_FEEDS}, {"ge"})

    def test_only_recent_assertive_football_headlines_receive_reservations(self):
        for title in ["Flamengo é campeão brasileiro", "Campeão brasileiro, Flamengo celebra conquista", "Inter é rebaixado para a Série B em 2027", "Botafogo cai para a Série B", "Inter repete trauma de 2016 e é rebaixado", "Campeão de novo com o Flamengo, atacante celebra"]:
            with self.subTest(title=title):
                self.assertEqual(news.priority_category(priority_item(1, title), NOW), "postround")
        for title in ["Flamengo pode ser campeão", "Flamengo não é campeão brasileiro", "Inter não foi rebaixado", "Botafogo escapa do rebaixamento", "Inter evita queda para a Série B", "Relembre: Flamengo é campeão em 2019", "Flamengo é campeão brasileiro em 2027", "Flamengo sub-17 é campeão", "Flamengo feminino é campeão", "Aniversário do título: Flamengo é campeão de 2019", "Flamengo é campeão brasileiro?", "Inter corre risco de ser rebaixado", "Não há rebaixados ainda", "Inter foi rebaixado há dez anos", "Flamengo é vice-campeão brasileiro", "Botafogo vai à Série B caso perca"]:
            with self.subTest(title=title):
                self.assertIsNone(news.priority_category(priority_item(1, title), NOW))
        self.assertIsNone(news.priority_category(priority_item(1, "Flamengo é campeão", date="2026-11-26T10:00:00Z"), NOW))

    def test_old_important_story_survives_six_newer_routines_without_erasing_club_minima(self):
        champion = priority_item(100, "Flamengo é campeão brasileiro", date="2026-11-28T10:00:00Z")
        routines = [priority_item(number, "Flamengo prepara os próximos treinos") for number in range(10)]
        others = [priority_item(200 + number, "Bahia prepara os próximos treinos", club="bahia") for number in range(10)]
        selected = news.select_items([champion, *routines, *others, champion], now=NOW)
        self.assertIn(champion["id"], {row["id"] for row in selected})
        self.assertEqual(len(selected), len({row["id"] for row in selected}))
        self.assertGreaterEqual(sum("bahia" in row["clubIds"] for row in selected), 3)
        self.assertEqual(next(row["publishedAt"] for row in selected if row["id"] == champion["id"]), champion["publishedAt"])

    def test_priority_reservations_are_bounded_and_do_not_reserve_all_one_club(self):
        facts = [priority_item(number, "Clube é campeão brasileiro", cup=True) for number in range(30)]
        previews = [priority_item(100 + number, "Final da Copa do Brasil: onde assistir", cup=True) for number in range(30)]
        chosen = news.priority_items([*facts, *previews], NOW)
        self.assertEqual(sum(news.priority_category(item, NOW) == "postround" for item in chosen), 12)
        self.assertEqual(sum(news.priority_category(item, NOW) == "cup-preview" for item in chosen), 4)
        same_club = [priority_item(number, "Flamengo é campeão brasileiro") for number in range(30)]
        self.assertEqual(len(news.priority_items(same_club, NOW)), 2)

    def test_jsonld_image_identity_and_credit_are_bound_to_the_exact_article(self):
        item = priority_item(1, "Flamengo é campeão brasileiro")
        image = {"@type": "ImageObject", "url": "https://s2-ge.glbimg.com/real.jpg", "width": 1200, "height": 800, "creditText": "Agência da fotografia"}
        article = {"@type": "NewsArticle", "headline": item["title"], "datePublished": item["publishedAt"], "mainEntityOfPage": {"@id": item["url"]}, "image": image, "author": {"name": "Repórter não é crédito fotográfico"}}
        self.assertEqual(news.article_image(article_html(item, structured=article), item), (image["url"], image["creditText"]))
        for field, value in [("headline", "Outra notícia de futebol"), ("datePublished", "2026-11-20T10:00:00Z"), ("mainEntityOfPage", "https://ge.globo.com/futebol/noticia/2026/11/30/outra.ghtml")]:
            changed = {**article, field: value}
            # Also remove the independent valid OG proof in this probe.
            raw = article_html(item, structured=changed, title="Outra manchete de futebol", published="2020-01-01T10:00:00Z")
            self.assertEqual(news.article_image(raw, item), (None, None))

    def test_ge_og_uses_first_article_date_and_only_its_image_caption(self):
        item = priority_item(1, "Botafogo é rebaixado para a Série B", club="botafogo")
        raw = article_html(item)
        self.assertEqual(news.article_image(raw, item), ("https://s2-ge.glbimg.com/photos/final.jpg", "Fotógrafo / Agência"))
        other_figure = article_html(item, figure_image="https://s2-ge.glbimg.com/other.jpg")
        self.assertEqual(news.article_image(other_figure, item), ("https://s2-ge.glbimg.com/photos/final.jpg", None))
        for changed in [article_html(item, canonical=item["url"].replace("priority-1", "other")), article_html(item, title="Outra notícia de futebol"), article_html(item, published="2020-01-01T10:00:00Z")]:
            self.assertEqual(news.article_image(changed, item), (None, None))

    def test_ge_amp_resize_caption_matches_the_full_underlying_photo_not_its_basename(self):
        item = priority_item(1, "Botafogo é rebaixado para a Série B", club="botafogo")
        origin = "i.s3.glbimg.com/v1/AUTH_publisher/internal_photos/bs/2026/A/B/unique/photo.jpg"
        og = "https://s2-ge.glbimg.com/signature/3000x0/https://" + origin
        resize = "https://s2-ge.glbimg.com/other/640x0/" + origin
        raw = article_html(item, image=og, figure_image=resize).replace(b"<img ", b"<amp-img ").replace(b"><figcaption>", b"></amp-img><figcaption>")
        self.assertEqual(news.article_image(raw, item), (og, "Fotógrafo / Agência"))
        unrelated = raw.replace(resize.encode(), resize.replace("unique/photo", "different/photo").encode())
        self.assertEqual(news.article_image(unrelated, item), (og, None))
        # A publisher can use a shorter OG headline while its H1 is the RSS
        # headline. Matching either EXACT same-article headline is sufficient.
        shortened = raw.replace((item["title"] + " | Ge").encode(), b"Botafogo cai para a Segunda Divisao | Ge")
        self.assertEqual(news.article_image(shortened, item), (og, "Fotógrafo / Agência"))

    def test_image_placeholder_and_foreign_host_never_become_cover_photos(self):
        item = priority_item(1, "Flamengo é campeão brasileiro")
        for image in ["https://s2-ge.glbimg.com/staticshare.png", "https://s2-ge.glbimg.com/default.jpg", "https://s2-ge.glbimg.com/placeholder.jpg", "https://evil.test/photo.jpg", "https://s2-ge.glbimg.com.evil.test/photo.jpg"]:
            self.assertEqual(news.article_image(article_html(item, image=image), item), (None, None))
        self.assertEqual(news.article_image(article_html(item, image="https://s2-ge.glbimg.com/photo.jfif"), item)[0], "https://s2-ge.glbimg.com/photo.jfif")

    def test_image_metadata_author_is_never_used_as_photo_credit(self):
        item = priority_item(1, "Flamengo é campeão brasileiro")
        base = {"@type": "NewsArticle", "headline": item["title"], "datePublished": item["publishedAt"], "image": {"@type": "ImageObject", "url": "https://s2-ge.glbimg.com/photo.jpg"}, "author": {"name": "Nome do repórter"}}
        self.assertEqual(news.article_image(article_html(item, structured=base), item), ("https://s2-ge.glbimg.com/photo.jpg", None))
        holder = {**base, "image": {**base["image"], "copyrightHolder": {"name": "Agência proprietária"}}}
        self.assertEqual(news.article_image(article_html(item, structured=holder), item)[1], "Agência proprietária")
        caption = {**base, "image": {**base["image"], "caption": "Time campeão — Foto: Agência vinculada"}}
        self.assertEqual(news.article_image(article_html(item, structured=caption), item)[1], "Agência vinculada")

    def test_enrichment_preserves_original_facts_and_handles_timeout_without_leaking(self):
        item = priority_item(1, "Flamengo é campeão brasileiro")
        original = dict(item)
        enriched = news.enrich_priority_images([item], lambda url: article_html(item), NOW)[0]
        self.assertEqual({key: value for key, value in enriched.items() if key not in {"imageUrl", "imageCredit"}}, {key: value for key, value in original.items() if key not in {"imageUrl", "imageCredit"}})
        self.assertEqual(item, original)
        def timeout(url):
            raise TimeoutError("private debug details")
        self.assertEqual(news.enrich_priority_images([item], timeout, NOW), [original])
        existing = {**item, "imageUrl": "https://s2-ge.glbimg.com/existing.jpg", "imageCredit": "Original"}
        self.assertEqual(news.enrich_priority_images([existing], lambda url: self.fail("No request for an existing photo"), NOW), [existing])

    def test_cup_index_discovery_rejects_foreign_tracking_stale_future_and_caps_at_eight(self):
        valid = [priority_item(number, "Final da Copa do Brasil: onde assistir", cup=True)["url"] for number in range(20)]
        bad = [valid[0].replace("ge.globo.com", "evil.test"), valid[0] + "?secret=x", valid[0] + "#section", valid[0].replace("2026/11/30", "2026/11/10"), valid[0].replace("2026/11/30", "2026/12/02"), valid[0].replace("https://", "https://user@")]
        index = ("<html>" + "".join('<a href="' + escape(url) + '">notícia</a>' for url in [*bad, *valid, *valid]) + "</html>").encode()
        links = news.cup_article_links(index, NOW)
        self.assertEqual(len(links), 8)
        self.assertTrue(set(links).issubset(valid))
        self.assertEqual(len(links), len(set(links)))

    def test_cup_article_outside_rss_is_discovered_with_its_original_date(self):
        item = priority_item(1, "Ingressos para a final da Copa do Brasil estão esgotados", cup=True)
        index = ('<a href="' + item["url"] + '">Final</a>').encode()
        rss_fetch = lambda source: b"[]" if source["id"] == "palmeiras" else rss([])
        calls = []
        def article_fetch(url):
            calls.append(url)
            return article_html(item, image="https://s2-ge.glbimg.com/arena.jfif")
        collected = news.collect(None, rss_fetch, NOW, image_fetcher=article_fetch, cup_index_fetcher=lambda url: index)
        self.assertEqual(len(collected["items"]), 1)
        fresh = collected["items"][0]
        self.assertEqual(fresh["url"], item["url"])
        self.assertEqual(fresh["publishedAt"], item["publishedAt"])
        self.assertEqual(fresh["imageUrl"], "https://s2-ge.glbimg.com/arena.jfif")
        self.assertLessEqual(len(fresh["sourceBrief"].split()), 25)
        self.assertNotIn("Article body", fresh["sourceBrief"])
        self.assertEqual(calls, [item["url"]])
        self.assertEqual(set(collected), {"version", "updatedAt", "windowDays", "maxItems", "sources", "clubFeeds", "items"})

    def test_cup_discovery_requires_its_own_cup_text_identity_date_and_not_a_game_placeholder(self):
        item = priority_item(1, "Final da Copa do Brasil: confira os ingressos", cup=True)
        self.assertIsNone(news.cup_item_from_article(article_html(item, title="Mixto monta elenco para estadual", description="Clube prepara a próxima temporada"), item["url"], NOW))
        self.assertIsNone(news.cup_item_from_article(article_html(item, title="Grêmio x Palmeiras ao vivo", description="Acompanhe o tempo real", image="https://s2-ge.glbimg.com/staticshare.png"), item["url"], NOW))
        self.assertIsNone(news.cup_item_from_article(article_html(item, published="2026-11-01T10:00:00Z"), item["url"], NOW))
        self.assertIsNone(news.cup_item_from_article(article_html(item, canonical=item["url"].replace("priority-1", "other")), item["url"], NOW))
        fresh = news.cup_item_from_article(article_html(item, image="https://s2-ge.glbimg.com/staticshare.png"), item["url"], NOW)
        self.assertIsNone(fresh["imageUrl"])

    def test_shared_article_budget_cache_and_failure_are_bounded_without_network(self):
        calls = []
        def fake(url):
            calls.append(url)
            return b"<html>metadata</html>"
        fetch = news.bounded_article_fetcher(fake)
        for number in range(16):
            self.assertEqual(fetch(str(number)), b"<html>metadata</html>")
        self.assertEqual(fetch("0"), b"<html>metadata</html>")
        with self.assertRaises(ValueError):
            fetch("extra")
        self.assertEqual(len(calls), 16)
        bad = news.bounded_article_fetcher(lambda url: b"x" * (news.ARTICLE_MAX_BYTES + 1))
        for _ in range(2):
            with self.assertRaises(ValueError):
                bad("same")

    def test_default_collect_remains_offline_injectable_and_index_timeout_preserves_previous(self):
        old = priority_item(1, "Flamengo é campeão brasileiro")
        rss_fetch = lambda source: b"[]" if source["id"] == "palmeiras" else rss([])
        previous = {"version": 1, "items": [old]}
        self.assertEqual(news.collect(previous, rss_fetch, NOW)["items"], [old])
        def timeout(url):
            raise TimeoutError("sensitive network details")
        result = news.collect(previous, rss_fetch, NOW, image_fetcher=timeout, cup_index_fetcher=timeout)
        self.assertEqual(result["items"], [old])
        self.assertNotIn("sensitive network details", json.dumps(result))
        self.assertIn("Parte dos feeds", result["sources"][0]["error"])

    def test_exact_html_transport_has_eight_second_timeout_size_cap_and_rejects_redirects(self):
        item = priority_item(1, "Flamengo é campeão brasileiro")
        requests, handlers = [], []
        class Response:
            def __init__(self, url):
                self.url = url
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self, limit):
                self_limit.assertEqual(limit, news.ARTICLE_MAX_BYTES + 1)
                return b"<html>metadata</html>"
        class Opener:
            def open(self, request, timeout):
                requests.append(request.full_url)
                self_limit.assertEqual(timeout, 8)
                return Response(request.full_url)
        self_limit = self
        def opener(*args):
            handlers.extend(args)
            return Opener()
        with patch.object(news, "build_opener", side_effect=opener):
            self.assertEqual(news.fetch_article_metadata(item["url"]), b"<html>metadata</html>")
            self.assertEqual(news.fetch_cup_index(), b"<html>metadata</html>")
            for url in ["https://evil.test/article.ghtml", "https://ge.globo.com:444/futebol/noticia/2026/11/30/article.ghtml", item["url"] + "?secret=x"]:
                with self.assertRaises(ValueError):
                    news.fetch_article_metadata(url)
            with self.assertRaises(ValueError):
                handlers[0].redirect_request(news.Request(item["url"]), None, 302, "Found", {}, "http://127.0.0.1/private")
            with self.assertRaises(ValueError):
                handlers[1].redirect_request(news.Request(news.CUP_TOPIC_URL), None, 302, "Found", {}, item["url"])
        self.assertEqual(requests, [item["url"], news.CUP_TOPIC_URL])

    def test_discovery_and_image_enrichment_share_sixteen_attempts_and_four_workers(self):
        import time
        from threading import Lock
        facts = [priority_item(number, "Clube é campeão brasileiro", cup=True) for number in range(12)]
        cups = [priority_item(100 + number, "Final da Copa do Brasil: ingressos disponíveis", cup=True) for number in range(20)]
        by_url = {item["url"]: item for item in [*facts, *cups]}
        index = ("".join('<a href="' + item["url"] + '">Final</a>' for item in cups)).encode()
        data = rss([(item["title"], item["url"], item["publishedAt"]) for item in facts])
        feed = lambda source: b"[]" if source["id"] == "palmeiras" else data
        calls, active, maximum, lock = [], 0, 0, Lock()
        def article(url):
            nonlocal active, maximum
            with lock:
                calls.append(url)
                active += 1
                maximum = max(maximum, active)
            try:
                time.sleep(.005)
                item = by_url[url]
                return article_html(item, image="https://s2-ge.glbimg.com/staticshare.png" if item in cups else "https://s2-ge.glbimg.com/photo.jpg")
            finally:
                with lock:
                    active -= 1
        result = news.collect(None, feed, NOW, image_fetcher=article, cup_index_fetcher=lambda url: index)
        self.assertEqual(len(calls), 16)
        self.assertEqual(len(calls), len(set(calls)))
        self.assertLessEqual(maximum, 4)
        self.assertEqual(sum(url in {item["url"] for item in cups} for url in calls), 8)
        self.assertEqual(len(result["items"]), len({item["id"] for item in result["items"]}))
        self.assertLessEqual(len(json.dumps(result).encode()), news.MAX_BYTES)

    def test_completed_team_celebration_requires_the_same_brief_and_enriches_its_missing_photo(self):
        item = priority_item(1, "Análise: Flamengo festeja com a torcida, mas se vê cercado de incertezas")
        item["sourceBrief"] = "Maracanã vive clima de celebração pelo décimo título"
        self.assertEqual(news.priority_category(item, NOW), "postround")
        self.assertIn(item["id"], {row["id"] for row in news.priority_items([item], NOW)})
        calls = []
        def image_fetcher(url):
            calls.append(url)
            return article_html(item)
        enriched = news.enrich_priority_images([item], image_fetcher, NOW)[0]
        self.assertEqual(calls, [item["url"]])
        self.assertEqual(enriched["imageUrl"], "https://s2-ge.glbimg.com/photos/final.jpg")
        self.assertEqual(enriched["publishedAt"], item["publishedAt"])
        rss_lead = "Leonardo Jardim confirma que não continua no Flamengo Depois de comemorar no Nubank Parque e em festas particulares, o Flamengo enfim conseguiu celebrar o título"
        self.assertEqual(len(rss_lead.split()), 25)
        actual_rss_item = {**item, "sourceBrief": rss_lead}
        self.assertEqual(news.priority_category(actual_rss_item, NOW), "postround")
        self.assertEqual(news.enrich_priority_images([actual_rss_item], image_fetcher, NOW)[0]["imageUrl"], enriched["imageUrl"])
        for changed in [
            {**item, "sourceBrief": "Não há celebração pelo décimo título"},
            {**item, "sourceBrief": "A festa pelo décimo título será realizada amanhã"},
            {**item, "sourceBrief": "A torcida aguarda novidades sobre o elenco"},
            {**item, "title": "Bruno Henrique festeja com a torcida e avalia aposentadoria"},
            {**item, "sourceBrief": rss_lead.replace("enfim conseguiu", "não conseguiu")},
            {**item, "sourceBrief": "A torcida acompanha a festa pelo título de 2025"},
        ]:
            with self.subTest(changed=changed):
                self.assertIsNone(news.priority_category(changed, NOW))
                self.assertEqual(news.enrich_priority_images([changed], lambda url: self.fail("No request for a rejected celebration"), NOW), [changed])

    def test_decisao_club_name_is_not_a_cup_match_phase(self):
        title = "Decisão Goiana garante vaga inédita na disputa da Copa do Brasil"
        item = priority_item(1, title, cup=True)
        self.assertIsNone(news.priority_category(item, NOW))
        raw = article_html(item, description="Clube assegurou participação na próxima edição da Copa do Brasil")
        self.assertIsNone(news.cup_item_from_article(raw, item["url"], NOW))
        for title in [
            "Final da Copa do Brasil: ingressos esgotados",
            "Semifinal da Copa do Brasil terá duelo no domingo",
            "Grêmio e Palmeiras decidem a Copa do Brasil",
            "Duelo decisivo pela Copa do Brasil movimenta domingo",
            "Decisão da Copa do Brasil terá estádio cheio",
        ]:
            with self.subTest(title=title):
                self.assertEqual(news.priority_category(priority_item(1, title, cup=True), NOW), "cup-preview")


if __name__ == "__main__":
    unittest.main()
