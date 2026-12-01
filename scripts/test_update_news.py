import importlib.util
import json
from pathlib import Path
import unittest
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
        self.assertEqual(len(selected), 66)
        self.assertEqual(sum(item["topic"] == "palmeiras" for item in selected), 6)
        self.assertEqual(len({item["id"] for item in selected}), 66)

    def test_allocation_fills_unused_slots_without_inventing_items(self):
        selected = news.select_items([ge_item(i) for i in range(90)] + [ge_item(200, "palmeiras")])
        self.assertEqual(len(selected), 61)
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
            self.assertLessEqual(sum(club_id in item["clubIds"] for item in selected), 6)
        self.assertEqual(sum(not item["clubIds"] for item in selected), 60)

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
        items = [ge_item(number) for number in range(70)]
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
        self.assertEqual(len(brief.split()), 25)
        self.assertNotIn("<", brief)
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
                 "2026-11-30T10:00:00Z", GE, NOW) for number in range(70)]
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
        self.assertEqual(sum(item["topic"] == "futebol" for item in selected), 45)
        self.assertEqual(sum(item["topic"] == "esportes" for item in selected), 15)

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


if __name__ == "__main__":
    unittest.main()
