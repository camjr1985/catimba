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
        self.assertEqual(len(selected), 60)
        self.assertEqual(sum(item["topic"] == "palmeiras" for item in selected), 6)
        self.assertEqual(len({item["id"] for item in selected}), 60)

    def test_allocation_fills_unused_slots_without_inventing_items(self):
        selected = news.select_items([ge_item(i) for i in range(90)] + [ge_item(200, "palmeiras")])
        self.assertEqual(len(selected), 60)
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
        self.assertEqual(set(result), {"version", "updatedAt", "windowDays", "maxItems", "sources", "items"})

    def test_malformed_previous_data_does_not_block_a_fresh_collection(self):
        malformed = {"version": 1, "sources": [{"id": []}], "items": [{"sourceId": []}]}
        result = news.collect(malformed, lambda source: rss([]) if source["id"] == "ge" else b"[]", NOW)
        self.assertEqual(result["items"], [])
        self.assertTrue(all(source["error"] is None for source in result["sources"]))
        result = news.collect({"version": 1, "sources": None, "items": None}, lambda source: b"invalid", NOW)
        self.assertEqual(result["items"], [])


if __name__ == "__main__":
    unittest.main()
