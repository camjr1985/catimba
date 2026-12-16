#!/usr/bin/env python3
"""Collect public sports headlines and links. No article bodies are retained."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from threading import Lock
import unicodedata
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen
import xml.etree.ElementTree as ET

UTC = timezone.utc
WINDOW_DAYS = 7
MAX_ITEMS = 1800
GENERAL_ITEMS = 80
MIN_CLUB_ITEMS = 3
CLUB_ITEMS = 8
MAX_BYTES = 4_000_000
POSTROUND_ITEMS = 12
CUP_PREVIEW_ITEMS = 4
PRIORITY_HOURS = 72
ARTICLE_MAX_BYTES = 2_000_000
CUP_TOPIC_URL = "https://ge.globo.com/futebol/copa-do-brasil/"
SOURCES = (
    {"id": "ge", "name": "ge", "url": "https://ge.globo.com/",
     "feed": "https://pox.globo.com/rss/ge/", "kind": "rss", "hosts": {"ge.globo.com"}},
    {"id": "palmeiras", "name": "Palmeiras Oficial", "url": "https://www.palmeiras.com.br/central-de-midia/noticias/",
     "feed": "https://www.palmeiras.com.br/wp-json/wp/v2/posts?per_page=60&orderby=date&order=desc&categories=3056&_embed=wp:featuredmedia&_fields=id,date_gmt,link,title,excerpt,categories,featured_media,_links,_embedded",
     "kind": "wordpress", "hosts": {"palmeiras.com.br", "www.palmeiras.com.br"}},
)
SOURCE_BY_ID = {source["id"]: source for source in SOURCES}
# Publisher topic feeds keep national and international football available even
# when the latest 100 headlines in the main sports feed are mostly regional.
# They retain the same reviewed publisher identity and item schema.
EDITORIAL_FEEDS = tuple({**SOURCE_BY_ID["ge"], "feed": "https://pox.globo.com/rss/ge/" + path}
                        for path in ("futebol/", "futebol/brasileirao-serie-a/",
                                     "futebol/futebol-internacional/", "futebol/libertadores/",
                                     "futebol/copa-do-brasil/", "futebol/futebol-internacional/copa-intercontinental/"))
GENERAL_REGION_QUOTAS = (("brasil", 32, 24), ("america-do-sul", 16, 12), ("mundo", 32, 24))
# These are the publisher's actual regional feeds. The short national paths for
# clubs such as Santos and Grêmio are obsolete feeds with articles from 2018.
CLUB_PATHS = {
    "flamengo": "futebol/times/flamengo/", "palmeiras": "futebol/times/palmeiras/",
    "atletico-mg": "futebol/times/atletico-mg/", "athletico-pr": "pr/futebol/times/athletico-pr/",
    "botafogo": "futebol/times/botafogo/", "corinthians": "futebol/times/corinthians/",
    "coritiba": "pr/futebol/times/coritiba/", "cruzeiro": "futebol/times/cruzeiro/",
    "fluminense": "futebol/times/fluminense/", "gremio": "rs/futebol/times/gremio/",
    "internacional": "rs/futebol/times/internacional/", "mirassol": "sp/tem-esporte/futebol/times/mirassol/",
    "red-bull-bragantino": "sp/vale-do-paraiba-regiao/futebol/times/bragantino/",
    "remo": "pa/futebol/times/remo/", "santos": "sp/santos-e-regiao/futebol/times/santos/",
    "sao-paulo": "futebol/times/sao-paulo/", "vasco": "futebol/times/vasco/",
    "vitoria": "ba/futebol/times/vitoria/", "bahia": "ba/futebol/times/bahia/",
    "chapecoense": "sc/futebol/times/chapecoense/",
}
def load_club_catalog(path=None):
    """Use only explicit publisher URLs in the reviewed shared club catalogue."""
    path = path or Path(__file__).resolve().parents[1] / "club-catalog-data.json"
    if not path.exists():
        return []
    payload = json.loads(path.read_text(encoding="utf-8"))
    rows = payload.get("clubs") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or len(rows) > 500:
        raise ValueError("invalid club catalogue")
    return [row for row in rows if isinstance(row, dict) and re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", str(row.get("id", "")))]


CLUB_CATALOG = load_club_catalog()
def load_world_catalog(path=None):
    path = path or Path(__file__).resolve().parents[1] / 'world-clubs-data.json'
    if not path.exists():
        return []
    payload = json.loads(path.read_text(encoding='utf-8'))
    rows = payload.get('clubs') if isinstance(payload, dict) and payload.get('version') == 1 else None
    if not isinstance(rows, list) or len(rows) > 300:
        raise ValueError('invalid international club catalogue')
    ids = set()
    for row in rows:
        if not isinstance(row, dict) or not re.fullmatch(r'world-espn-\d{1,20}', str(row.get('id', ''))) or row['id'] != 'world-espn-' + str(row.get('espnId', '')) or row['id'] in ids:
            raise ValueError('invalid international club identity')
        ids.add(row['id'])
    return rows


WORLD_CLUB_CATALOG = load_world_catalog()
WORLD_BY_ID = {row['id']: row for row in WORLD_CLUB_CATALOG}
CLUB_BY_ID = {row['id']: row for row in [*CLUB_CATALOG, *WORLD_CLUB_CATALOG]}


def club_words(value):
    folded = ''.join(char for char in unicodedata.normalize('NFD', str(value or '')) if not unicodedata.combining(char))
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', folded.lower()).split())


_alias_owners = {}
for _club in CLUB_CATALOG:
    for _name in [_club.get('name'), _club.get('officialName'), _club.get('fullName'), *(_club.get('aliases') or [])]:
        _alias = club_words(_name)
        if _alias:
            _alias_owners.setdefault(_alias, set()).add(_club['id'])
_club_aliases = {club['id']: sorted({alias for name in [club.get('name'), club.get('officialName'), club.get('fullName'), *(club.get('aliases') or [])]
                                    if (alias := club_words(name)) and (alias == club_words(club.get('name')) or len(_alias_owners[alias]) == 1)}, key=len, reverse=True)
                 for club in CLUB_CATALOG}


def direct_club_mention(title, club_id, aliases=None):
    current = club_words(title)
    aliases = _club_aliases.get(club_id, []) if aliases is None else aliases
    for alias in aliases:
        current = re.sub(r'\bex(?: (?:jogador|jogadora|atacante|meia|volante|goleiro|goleira|zagueiro|lateral|tecnico|treinador))?(?: (?:do|da|de))? ' + re.escape(alias) + r'\b', ' ', current)
    return any(' ' + alias + ' ' in ' ' + current + ' ' for alias in aliases)


CLUB_IDS = tuple(dict.fromkeys([*CLUB_PATHS, *(row["id"] for row in CLUB_CATALOG)]))
KNOWN_CLUB_IDS = set(CLUB_IDS) | set(WORLD_BY_ID)
_world_name_owners = {}
for _club in WORLD_CLUB_CATALOG:
    for _name in [_club.get('name'), _club.get('officialName')]:
        if _alias := club_words(_name):
            _world_name_owners.setdefault(_alias, set()).add(_club['id'])
_world_canonical = {club['id']: sorted({alias for name in [club.get('name'), club.get('officialName')]
                                      if (alias := club_words(name)) and (' ' in alias or len(alias) >= 6) and len(_world_name_owners[alias]) == 1}, key=len, reverse=True)
                    for club in WORLD_CLUB_CATALOG}
_psg_owners = [club for club in WORLD_CLUB_CATALOG if 'PSG' in (club.get('aliases') or [])]
if len(_psg_owners) == 1 and 'psg' not in _alias_owners and club_words(_psg_owners[0].get('name')) == 'paris saint germain':
    _world_canonical[_psg_owners[0]['id']].append('psg')


def strong_world_path(url):
    parsed = urlsplit(url)
    return parsed.hostname == 'ge.globo.com' and bool(re.match(r'^/futebol/(?:futebol-internacional|liga-dos-campeoes|liga-europa|libertadores|sul-americana|mundial-de-clubes)(?:/|$)', parsed.path))


def world_club_mention(title, club_id, *, provided=False):
    current = club_words(title)
    canonical = list(_world_canonical.get(club_id, []))
    if provided:
        club = WORLD_BY_ID[club_id]
        canonical.extend(alias for name in [club.get('name'), club.get('officialName')] if (alias := club_words(name)) and len(_world_name_owners[alias]) == 1)
    aliases = [alias for alias in dict.fromkeys(canonical) if alias != 'psg' or re.search(r'\bPSG\b', str(title or ''))]
    if not any(' ' + alias + ' ' in ' ' + current + ' ' for alias in aliases):
        return False
    if 'barcelona' in aliases and re.search(r'\bbarcelona (?:sc|de guayaquil|de ilheus|ro|sp)\b', current):
        return False
    if 'juventus' in aliases and re.search(r'\bjuventus (?:sp|sc|da mooca|de sao paulo|de jaragua|do jaragua)\b', current):
        return False
    if 'psg' in aliases and re.search(r'\bpsg (?:sp|rj|sc|academy|de|da|do|del)\b', current):
        return False
    allowed = {'o','a','os','as','clube','time','equipe','contra','do','da','no','na','pelo','pela','ao','entre','e','x','versus','apos','sem','com','fc','cf','sc','afc','ac'}
    subject = ''.join(char for char in unicodedata.normalize('NFD', str(title or '')) if not unicodedata.combining(char))
    for alias in (name for name in aliases if ' ' not in name):
        subject = re.sub(r'\b([a-z]+)\s+(' + re.escape(alias) + r')\b', lambda match: match[1] if match[1][:1].isupper() and club_words(match[1]) not in allowed and not (club_words(match[1]) == 'como' and not subject[:match.start()].strip()) else match[0], subject, flags=re.I)
        subject = re.sub(r'\b(' + re.escape(alias) + r')\s+([a-z]+)\b', lambda match: match[2] if match[2][:1].isupper() and club_words(match[2]) not in allowed else match[0], subject, flags=re.I)
    return direct_club_mention(subject, club_id, aliases)


_catalog_feeds = {}
for _row in CLUB_CATALOG:
    _feed = _row.get("newsFeed") or _row.get("feedUrl")
    if isinstance(_feed, str) and re.fullmatch(r"https://pox\.globo\.com/rss/ge/(?:[a-z0-9-]+/)*futebol/times/[a-z0-9-]+/", _feed):
        _catalog_feeds[_row["id"]] = _feed
        CLUB_PATHS[_row["id"]] = _feed.removeprefix("https://pox.globo.com/rss/ge/")
CLUB_FEEDS = tuple({**SOURCE_BY_ID["ge"], "feed": _catalog_feeds.get(club_id, "https://pox.globo.com/rss/ge/" + path),
                    "clubId": club_id} for club_id, path in CLUB_PATHS.items())
IMAGE_HOSTS = {"ge": {"s2-ge.glbimg.com"}, "palmeiras": {"www.palmeiras.com.br", "palmeiras.com.br"}}
MEDIA = "{http://search.yahoo.com/mrss/}"


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, value):
        self.parts.append(value)


class FirstImage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.image = None

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "img" and self.image is None:
            self.image = dict(attrs)


def clean_title(value):
    if not isinstance(value, str) or len(value) > 4000:
        return ""
    parser = PlainText()
    parser.feed(value)
    title = " ".join("".join(parser.parts).split())
    title = "".join(character for character in title if character.isprintable())
    return title if 8 <= len(title) <= 300 else ""


def iso(value):
    return value.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_date(value):
    if not isinstance(value, str) or len(value) > 100:
        return None
    try:
        date = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        try:
            date = parsedate_to_datetime(value)
        except (ValueError, TypeError, OverflowError):
            return None
    if date.tzinfo is None:
        date = date.replace(tzinfo=UTC)
    return date.astimezone(UTC)


MAJOR_MATCH_PATH = re.compile(r"^/futebol/(?:futebol-internacional/)?(?:copa-intercontinental|copa-do-mundo-de-clubes|liga-dos-campeoes)/jogo/(\d{2}-\d{2}-20\d{2})/[a-z0-9-]+\.ghtml$")

def major_title_headline(title, url=""):
    text = club_words(title)
    if "?" in str(title) or re.search(r"\b(?:nao|nunca|nega|desmente|pode|podera|poderia|sera|seria|busca|tenta|sonha|relembra|relembre|lembra|aniversario|ex jogador|ex atleta|contrata|contratado|reforco|todos os campeoes|veja lista|ranking|sub ?\d+|feminino|feminina|futsal|volei|basquete|africana|asiatica|afc|caf|concacaf)\b", text):
        return False
    if not re.search(r"\b(?:mundial|intercontinental|champions league|liga dos campeoes)\b", text) and not MAJOR_MATCH_PATH.fullmatch(urlsplit(url).path):
        return False
    return bool(re.search(r"\b(?:(?:e|foi|se torna|se tornou|se sagra|se sagrou) (?:o |a )?(?:(?:bi|tri|tetra|penta|hexa|hepta|octa|enea|deca))?campe(?:ao|a)|(?:conquista|conquistou|vence|venceu|ganha|ganhou|fatura|faturou|levanta|levantou) (?:o |a )?(?:titulo|taca|trofeu|mundial|intercontinental|champions|liga dos campeoes))\b", text))

def major_title_item(item, now):
    date = parse_date(item.get("publishedAt"))
    ids = set(item.get("clubIds") or [])
    if item.get("topic") not in {"futebol", "palmeiras"} or date is None or not now-timedelta(hours=48) <= date <= now or not ids.intersection(set(CLUB_BY_ID) | set(WORLD_BY_ID)):
        return False
    title = club_words(item.get("title"))
    if any(int(year) < date.year for year in re.findall(r"\b(?:19|20)\d{2}\b", title)):
        return False
    return major_title_headline(item.get("title"), item.get("url", ""))

def canonical_url(value, source):
    if not isinstance(value, str) or len(value) > 2000 or any(ord(char) < 32 for char in value):
        return None
    try:
        url = urlsplit(html.unescape(value.strip()))
        if (url.scheme != "https" or url.username or url.password or url.port
                or url.hostname not in source["hosts"] or not url.path.startswith("/")):
            return None
    except ValueError:
        return None
    if source["id"] == "ge" and (("/noticia/" not in url.path and not MAJOR_MATCH_PATH.fullmatch(url.path)) or not url.path.endswith(".ghtml")):
        return None
    if source["id"] == "palmeiras" and not re.fullmatch(r"/noticias/[^?#]+", url.path):
        return None
    host = "palmeiras.com.br" if source["id"] == "palmeiras" else "ge.globo.com"
    return urlunsplit(("https", host, url.path, "", ""))


def image_url(value, source):
    if not isinstance(value, str) or len(value) > 2500 or any(character.isspace() or ord(character) < 32 for character in value):
        return None
    try:
        url = urlsplit(html.unescape(value))
        if (url.scheme != "https" or url.username or url.password or url.port
                or url.hostname not in IMAGE_HOSTS[source["id"]]
                or not re.search(r"\.(?:jpe?g|jfif|png|webp|gif|avif)$", url.path, re.I)):
            return None
    except ValueError:
        return None
    if source["id"] == "palmeiras" and not url.path.startswith("/wp-content/uploads/"):
        return None
    return urlunsplit((url.scheme, url.netloc, url.path, url.query, ""))


def image_credit(value):
    if not isinstance(value, str) or len(value) > 2000:
        return None
    parser = PlainText()
    parser.feed(value)
    text = " ".join("".join(parser.parts).split())
    text = "".join(character for character in text if character.isprintable())
    return text if text and len(text) <= 200 else None


def substantial_image(width, height, *, required=False):
    if width is None and height is None:
        return not required
    try:
        return int(width) >= 300 and int(height) >= 160
    except (ValueError, TypeError):
        return False


def rss_image(entry, source):
    candidates = entry.findall(f"{MEDIA}content") + entry.findall(f"{MEDIA}group/{MEDIA}content")
    for media in candidates:
        kind = media.get("medium") == "image" or media.get("type", "").startswith("image/")
        url = image_url(media.get("url"), source)
        if kind and url and substantial_image(media.get("width"), media.get("height")):
            credit = media.findtext(f"{MEDIA}credit") or entry.findtext(f"{MEDIA}credit")
            return url, image_credit(credit)
    description = entry.findtext("description") or ""
    parser = FirstImage()
    parser.feed(description)
    attrs = parser.image
    if attrs and substantial_image(attrs.get("width"), attrs.get("height")):
        url = image_url(attrs.get("src"), source)
        if url:
            return url, image_credit(entry.findtext(f"{MEDIA}credit"))
    return None, None


def wordpress_image(post, source):
    featured_id = post.get("featured_media")
    embedded = post.get("_embedded")
    media_list = embedded.get("wp:featuredmedia") if isinstance(embedded, dict) else None
    if not isinstance(featured_id, int) or featured_id <= 0 or not isinstance(media_list, list):
        return None, None
    for media in media_list:
        if not isinstance(media, dict) or media.get("id") != featured_id or media.get("media_type") != "image" or media.get("mime_type") not in {"image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"}:
            continue
        details = media.get("media_details")
        if not isinstance(details, dict) or not substantial_image(details.get("width"), details.get("height"), required=True):
            continue
        sizes = details.get("sizes") if isinstance(details.get("sizes"), dict) else {}
        large = sizes.get("large") if isinstance(sizes.get("large"), dict) else {}
        url = image_url(large.get("source_url"), source) if substantial_image(large.get("width"), large.get("height"), required=True) else None
        url = url or image_url(media.get("source_url"), source)
        if not url:
            continue
        caption = media.get("caption")
        caption_text = caption.get("rendered") if isinstance(caption, dict) else ""
        match = re.search(r"(?:Foto|Cr[eé]dito|Imagem)\s*:\s*([^\)]+)", caption_text or "", re.I)
        metadata = details.get("image_meta") if isinstance(details.get("image_meta"), dict) else {}
        credit = image_credit(match.group(1)) if match else None
        credit = credit or image_credit(metadata.get("credit")) or image_credit(metadata.get("copyright"))
        return url, credit
    return None, None


def club_ids(url, source, saved=None, *, title=''):
    """Club feeds discover stories; only the club path or supported tags attribute them."""
    path_matches = {club_id for club_id, path in CLUB_PATHS.items() if urlsplit(url).path.startswith("/" + path)}
    ids = path_matches if len(path_matches) == 1 else set()
    if source["id"] == "palmeiras":
        ids.add("palmeiras")
    candidates = {club_id for club_id in saved if isinstance(club_id, str) and club_id in KNOWN_CLUB_IDS} if isinstance(saved, list) else set()
    if source.get('clubId') in CLUB_IDS:
        candidates.add(source['clubId'])
    if len(candidates) > 2:
        return sorted(ids)
    primary = bool(ids)
    def base(name):
        return re.sub(r' (?:ac|al|am|ap|ba|ce|df|es|go|ma|mg|ms|mt|pa|pb|pe|pi|pr|rj|rn|ro|rr|rs|sc|se|sp|to)$', '', club_words(name))
    for club_id in candidates:
        club = CLUB_BY_ID.get(club_id, {})
        if club_id in WORLD_BY_ID:
            if not primary and strong_world_path(url) and world_club_mention(title, club_id, provided=True):
                ids.add(club_id)
            continue
        homonym = any(primary.get('uf') != club.get('uf') and base(primary.get('name')) == base(club.get('name'))
                      for primary_id in ids if (primary := CLUB_BY_ID.get(primary_id)))
        if homonym and (' ' + base(club.get('name')) + ' ' + str(club.get('uf', '')).lower() + ' ') not in ' ' + club_words(title) + ' ':
            continue
        if direct_club_mention(title, club_id):
            ids.add(club_id)
    if not primary and strong_world_path(url):
        world_matches = {club['id'] for club in WORLD_CLUB_CATALOG if world_club_mention(title, club['id'])}
        if len(world_matches) <= 2 and len(ids | world_matches) <= 2:
            ids.update(world_matches)
    return sorted(ids)


def item_from(title, url, published_at, source, now, *, image=None, credit=None, saved_clubs=None, brief=None, author=None):
    title, url, date = clean_title(title), canonical_url(url, source), parse_date(published_at)
    if not title or not url or date is None:
        return None
    if date < now - timedelta(days=WINDOW_DAYS) or date > now + timedelta(minutes=5):
        return None
    match = MAJOR_MATCH_PATH.fullmatch(urlsplit(url).path)
    if match:
        try:
            if datetime.strptime(match[1], "%d-%m-%Y").date() != date.date() or not major_title_headline(title, url):
                return None
        except ValueError:
            return None
    topic = "palmeiras" if source["id"] == "palmeiras" or re.search(r"\bpalmeiras\b", title, re.I) or "/times/palmeiras/" in url else "futebol" if re.search(r"/(?:futebol|gato-mestre)/", url) else "esportes"
    region = region_for(title, url, source)
    image = image_url(image, source)
    return {"id": hashlib.sha256(url.encode("utf-8")).hexdigest()[:20],
            "title": title, "url": url, "sourceId": source["id"], "sourceName": source["name"],
            "publishedAt": iso(date), "topic": topic, "region": region,
            "imageUrl": image, "imageCredit": image_credit(credit) if image else None,
            "clubIds": club_ids(url, source, saved_clubs, title=title),
            "sourceBrief": source_brief(brief), "author": image_credit(author)}


def source_brief(value):
    """A short attributed excerpt, never a stored article body."""
    if not isinstance(value, str) or len(value) > 20_000:
        return None
    parser = PlainText()
    parser.feed(re.sub(r"</?(?:p|div|br)\b[^>]*>", "\n", value, flags=re.I))
    raw = "".join(parser.parts)
    for line in raw.splitlines():
        line = " ".join("".join(c for c in line if c.isprintable()).split())
        if not line or re.search(r"melhores momentos|\baos \d+ min\b|\bgol de dentro\b|initial plugin text|^\s*\+", line, re.I):
            continue
        selected, count = [], 0
        for sentence in re.split(r"(?<=[.!?])\s+", line):
            words = sentence.split()
            if len(words) < 3 or re.search(r"\b(?:a|o|os|as|de|da|do|das|dos|e|em|com|por|para|que|um|uma|pelo|pela|ao|aos|se|no|na)\s*$", sentence, re.I) or sentence.endswith(("…", "...")) or (len(words) > 20 and not re.search(r"[.!?][\"”']?$", sentence)):
                continue
            if count + len(words) > 25 or len(" ".join([*selected, sentence])) > 500:
                if selected:
                    break
                continue
            selected.append(sentence)
            count += len(words)
        if selected:
            return " ".join(selected)
    return None


def region_for(title, url, source):
    """An automatic editorial grouping, not a claimed fact about event location."""
    text = (url + " " + title).lower()
    if source["id"] == "palmeiras":
        return "brasil"
    # The international desk is world football even when its headline mentions
    # an Argentine player or a Brazilian club in a transfer story.
    if "/futebol/futebol-internacional/" in url:
        return "mundo"
    if re.search(r"libertadores|sul-americana|conmebol|argent(in|ina)|uruguai|paraguai|colombia|colômbia|equador|bolivia|bolívia|venezuela|\bchile\b|\bperu\b", text):
        return "america-do-sul"
    if re.search(r"futebol-internacional|formula-1|formula1|/nba/|/nfl/|liga-dos-campeoes|champions|premier-league|mundial|copa-do-mundo|olimpiadas|olímp|/tenis/", text):
        return "mundo"
    if re.search(r"/futebol/times/|/gato-mestre/|brasileir|brasil|copa-do-brasil|paulista|carioca|superliga|/nbb/", text):
        return "brasil"
    if re.search(r"ge\.globo\.com/(ac|al|am|ap|ba|ce|df|es|go|ma|mg|ms|mt|pa|pb|pe|pi|pr|rj|rn|ro|rr|rs|sc|se|sp|to)/", url):
        return "brasil"
    return "mundo"


def parse_source(data, source, now):
    if source["kind"] == "wordpress":
        posts = json.loads(data)
        if not isinstance(posts, list) or len(posts) > 100:
            raise ValueError("invalid posts")
        items = []
        for post in posts:
            if not isinstance(post, dict) or 3056 not in (post.get("categories") or []):
                continue
            title = post.get("title")
            if not isinstance(title, dict):
                continue
            image, credit = wordpress_image(post, source)
            excerpt = post.get("excerpt")
            item = item_from(title.get("rendered"), post.get("link"), post.get("date_gmt"), source, now, image=image, credit=credit,
                             brief=excerpt.get("rendered") if isinstance(excerpt, dict) else None)
            if item:
                items.append(item)
        return items
    if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("unsupported XML declaration")
    root = ET.fromstring(data)
    channel = root.find("channel")
    if root.tag != "rss" or channel is None:
        raise ValueError("invalid RSS")
    entries = channel.findall("item")
    if len(entries) > 1000:
        raise ValueError("too many entries")
    items = []
    for entry in entries:
        image, credit = rss_image(entry, source)
        subtitle = entry.findtext("{http://www.w3.org/2005/Atom}subtitle")
        brief = entry.findtext("description")
        if subtitle and subtitle.strip():
            # The publisher's editorial subtitle belongs to this headline. The
            # description often begins with a different embedded video's title.
            # Keep the whole subtitle or a complete short sentence; never fall
            # back to that video when the subtitle exceeds the excerpt budget.
            subtitle = " ".join(subtitle.split())
            trailing = re.search(r"\b(?:a|o|os|as|de|da|do|das|dos|e|em|com|por|para|que|um|uma|pelo|pela|ao|aos|se|no|na)$", subtitle, re.I)
            brief = None if trailing else source_brief(subtitle if re.search(r"[.!?][\"”']?$", subtitle) else subtitle + ".")
        item = item_from(entry.findtext("title"), entry.findtext("link"), entry.findtext("pubDate"), source, now, image=image, credit=credit,
                         brief=brief, author=entry.findtext("{http://purl.org/dc/elements/1.1/}creator") or entry.findtext("author"))
        if item:
            items.append(item)
    return items


def fetch_source(source):
    request = Request(source["feed"], headers={"User-Agent": "CatimbaNews/1.0 (+https://camjr1985.github.io/catimba/)",
                                            "Accept": "application/rss+xml, application/xml, application/json"})
    with urlopen(request, timeout=8) as response:
        # Redirects must stay with the publisher, too.
        final = urlsplit(response.url)
        permitted = source["hosts"] | ({"pox.globo.com"} if source["id"] == "ge" else set())
        if final.scheme != "https" or final.hostname not in permitted:
            raise ValueError("unexpected redirect")
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("large response")
        return data


def cup_decisive_context(text):
    # A club can be named "Decisão". The isolated noun is not a match phase.
    return bool(re.search(r"\b(?:final|finais|semifinal|semifinais|quartas de final|decidem|duelo decisivo)\b|\bdecisao (?:da|desta|na|pela) (?:copa do brasil|competicao)\b|\bdecide (?:a|o) (?:final|titulo|vaga na final)\b", text))


def completed_team_title_celebration(item, title):
    """A team celebrates with supporters AND its supplied brief confirms a title."""
    verb = re.search(r"\b(?:festeja|celebra|comemora)\b", title)
    brief = item.get("sourceBrief")
    if not verb or not isinstance(brief, str) or not 1 <= len(brief.split()) <= 25:
        return False
    actor = re.sub(r"^analise ", "", title[:verb.start()].strip())
    if not any(actor in _club_aliases.get(club_id, []) for club_id in item.get("clubIds", [])):
        return False
    if not re.search(r"\b(?:com (?:a |sua )?torcida|com (?:os )?torcedores|no maracana)\b", title[verb.end():]):
        return False
    text = club_words(brief)
    if re.search(r"\b(?:nao|nunca) (?:enfim )?(?:conseguiu|consegue|pode|vai) (?:celebrar|comemorar|festejar)\b|\b(?:nao|nunca) (?:ha |houve |havera )?(?:a )?(?:celebracao|festa|titulo|conquista)\b|\bsem (?:o |a )?(?:titulo|conquista|celebracao|festa)\b|\b(?:sera|ocorrera|acontecera|amanha|futura|futuro|relembra|homenagem|aniversario)\b|\b(?:vai|ira|pretende|planeja|prepara|projeta|promete) (?:festejar|celebrar|comemorar|fazer|organizar)\b", text):
        return False
    prior_title = re.search(r"\b(?:titulo|taca|brasileirao) (?:de |do )?((?:19|20)\d{2})\b", text)
    published = parse_date(item.get("publishedAt"))
    if prior_title and published and int(prior_title[1]) < published.year:
        return False
    ordinal = r"(?:primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|oitavo|nono|decimo(?: (?:primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|oitavo|nono))?|vigesimo|trigesimo|\d+)"
    return bool(re.search(r"\b(?:celebracao|festa) pelo (?:" + ordinal + r" )?titulo\b|\bconseguiu (?:celebrar|comemorar|festejar) (?:o|seu) titulo\b", text))


def priority_category(item, now=None):
    """Conservative collection reservation only; the shared JS ranks the edition.

    This does not certify results, infer a winner from a score, or rewrite a
    headline. Only recent assertive publisher headlines receive spare slots.
    """
    now = now or datetime.now(UTC)
    if major_title_item(item, now):
        return "world-title"
    date = parse_date(item.get("publishedAt"))
    if (item.get("topic") not in {"futebol", "palmeiras"} or item.get("region") != "brasil"
            or date is None or not now - timedelta(hours=PRIORITY_HOURS) <= date <= now + timedelta(minutes=5)):
        return None
    title = club_words(item.get("title"))
    if "?" in str(item.get("title", "")):
        return None
    if re.search(r"\b(?:pode|podera|poderia|possivel|possibilidade|talvez|rumor|rumores|boato|boatos|desmente|nega|relembre|relembra|feminino|feminina|sub ?\d{2}|categorias de base|futebol de base|amador|amadora)\b|\b(?:homenagem|aniversario) (?:da|do|de) (?:queda|rebaixamento|titulo|conquista)\b", title):
        return None
    if re.search(r"\b(?:nao|nunca) (?:e|foi|esta|sera|se tornou|se sagra)? ?(?:o |a )?(?:campeao|campea|rebaixado|rebaixada|cai|caiu)\b|\b(?:escapa|escapou|evita|evitou|livra|livrou)\b.{0,30}\b(?:queda|rebaixamento|serie b)\b", title):
        return None
    historical = re.search(r"\b(?:campeao|campea|titulo|rebaixado|rebaixamento)\b.{0,22}\b((?:19|20)\d{2})\b", title)
    if historical and int(historical[1]) < now.year:
        return None
    champion = re.search(r"\b(?:e|foi|se torna|se sagra|esta|termina) (?:o |a )?(?:(?:bi|tri|tetra|penta|hexa|hepta|octa|enea|deca))?campe(?:ao|a)\b|\bcampe(?:ao|a) (?:brasileiro|brasileira|do brasileirao|da serie [ab]|de novo|novamente)\b|\b(?:conquista|conquistou|garante|garantiu) (?:o |seu )?(?:titulo|brasileirao)\b", title)
    relegated = re.search(r"\brebaixad[oa]s?\b|\b(?:rebaixamento|queda) (?:confirmad[oa]|decretad[oa])\b|\b(?:cai|caiu|vai|cairam) (?:para |pra |a )?(?:a )?serie b\b", title)
    if (champion or relegated) and re.search(r"\b(?:risco|caso|depende|precisa|ainda nao|nao ha|sera campeao|sera campea|sera rebaixado|sera rebaixada|vice campeao|vice campea)\b|\bha (?:\d+|dez|vinte|trinta) anos\b", title):
        return None
    if champion and historical and int(historical[1]) > now.year:
        return None
    if champion or relegated or completed_team_title_celebration(item, title):
        return "postround"
    cup = "copa do brasil" in title or "/copa-do-brasil/" in str(item.get("url", ""))
    if cup and cup_decisive_context(title):
        return "cup-preview"
    return None


def priority_items(items, now=None):
    """At most twelve post-round and four Cup items, at most two per club/type."""
    ordered = sorted(items, key=lambda item: (item["publishedAt"], item["id"]), reverse=True)
    result, seen, counts = [], set(), {}
    for kind, limit in (("world-title", 4), ("postround", POSTROUND_ITEMS), ("cup-preview", CUP_PREVIEW_ITEMS)):
        taken = 0
        for item in ordered:
            if taken >= limit:
                break
            if item["id"] in seen or priority_category(item, now) != kind:
                continue
            clubs = item.get("clubIds") or []
            if any(counts.get((kind, club), 0) >= 2 for club in clubs):
                continue
            result.append(item)
            seen.add(item["id"])
            taken += 1
            for club in clubs:
                counts[kind, club] = counts.get((kind, club), 0) + 1
    return result


def image_reference(value):
    """The same ge photo across its publisher CDN's different resize URLs."""
    value = image_url(value, SOURCE_BY_ID["ge"])
    if not value:
        return None
    origin = re.search(r"(?:^|/)(?:https?://)?i\.s3\.glbimg\.com(/v1/[A-Za-z0-9_]+/internal_photos/bs/[^?#]+)$", urlsplit(value).path)
    return ("ge-internal-photo", origin[1]) if origin else ("url", value)


class ArticleImageMetadata(HTMLParser):
    """Keep only identity/date/image metadata and image-bound figure captions."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.head = False
        self.canonicals, self.og_urls, self.og_titles, self.og_images, self.og_descriptions = [], [], [], [], []
        self.publication = None
        self.json_scripts, self.script = [], None
        self.stack, self.figures, self.figure, self.caption = [], [], None, False
        self.headline, self.in_headline = [], False

    def handle_starttag(self, tag, attributes):
        tag, attrs = tag.lower(), dict(attributes)
        if tag == "head":
            self.head = True
        if tag == "h1" and not self.headline and ("content-head__title" in attrs.get("class", "").split() or attrs.get("itemprop") == "headline"):
            self.in_headline = True
        video = (self.stack[-1][1] if self.stack else False) or "VideoObject" in attrs.get("itemtype", "")
        if tag not in {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}:
            self.stack.append((tag, video))
        if self.head and tag == "link" and "canonical" in attrs.get("rel", "").lower().split():
            self.canonicals.append(attrs.get("href"))
        if self.head and tag == "meta":
            target = {"og:url": self.og_urls, "og:title": self.og_titles, "og:image": self.og_images, "og:description": self.og_descriptions}.get(attrs.get("property", "").lower())
            if target is not None:
                target.append(attrs.get("content"))
        if not video and self.publication is None and attrs.get("itemprop", "").lower() == "datepublished" and tag in {"meta", "time"}:
            self.publication = attrs.get("content") or attrs.get("datetime")
        if tag == "script" and attrs.get("type", "").split(";", 1)[0].lower() == "application/ld+json" and len(self.json_scripts) < 16:
            self.script = []
        if tag == "figure" and len(self.figures) < 100:
            self.figure = {"images": set(), "caption": []}
        if self.figure is not None:
            if tag == "figcaption":
                self.caption = True
            if tag in {"img", "amp-img", "source"}:
                values = [attrs.get("src"), attrs.get("data-src")]
                for name in ("srcset", "data-srcset"):
                    values.extend(part.strip().split()[0] for part in attrs.get(name, "")[:8000].split(",") if part.strip())
                for raw in values:
                    if value := image_reference(raw):
                        self.figure["images"].add(value)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag == "head":
            self.head = False
        if tag == "h1":
            self.in_headline = False
        if tag == "script" and self.script is not None:
            self.json_scripts.append("".join(self.script))
            self.script = None
        if tag == "figcaption":
            self.caption = False
        if tag == "figure" and self.figure is not None:
            self.figures.append(self.figure)
            self.figure, self.caption = None, False
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, value):
        if self.in_headline and sum(map(len, self.headline)) < 500:
            self.headline.append(value[:500])
        if self.script is not None and sum(map(len, self.script)) < 500_000:
            self.script.append(value[:500_000 - sum(map(len, self.script))])
        if self.caption and self.figure is not None and sum(map(len, self.figure["caption"])) < 2000:
            self.figure["caption"].append(value[:2000])


def completed_title_image(data, item):
    """Photo explicitly attached to the exact final's post-game coverage."""
    try:
        canonical = item['url']
        match = MAJOR_MATCH_PATH.fullmatch(urlsplit(canonical).path)
        if not match or not major_title_headline(item.get('title'), canonical):
            return None, None
        event_date = datetime.strptime(match[1], '%d-%m-%Y').date().isoformat()
        if parse_date(item['publishedAt']).date().isoformat() != event_date:
            return None, None
        text = data.decode('utf-8-sig', errors='strict')
        scripts = re.findall(r'<script\b[^>]*>([\s\S]*?)</script>', text, re.I)
        decoder = json.JSONDecoder()
        for script in scripts:
            if not re.search(r'window\.trv2\s*=\s*\{', script):
                continue
            t = re.search(r'\btransmission\s*:\s*', script)
            p = re.search(r'\bplays\s*:\s*Array\.from\(\s*', script)
            if not t or not p:
                continue
            transmission, _ = decoder.raw_decode(script[t.end():])
            plays, _ = decoder.raw_decode(script[p.end():])
            game = transmission.get('match', {})
            slug = game.get('homeTeam', {}).get('slug', '') + '-' + game.get('awayTeam', {}).get('slug', '')
            if transmission.get('url') != canonical or transmission.get('sport') != 'FOOTBALL' or transmission.get('period', {}).get('id') != 'POS_JOGO' or game.get('startDate') != event_date or not urlsplit(canonical).path.endswith('/'+slug+'.ghtml') or club_words(transmission.get('title')) != club_words(item.get('title')) or not isinstance(plays, list) or len(plays) > 1500:
                return None, None
            for play in plays:
                stamp = parse_date(play.get('createdAt'))
                if play.get('period', {}).get('id') != 'POS_JOGO' or stamp is None or stamp.date().isoformat() != event_date:
                    continue
                for block in play.get('body', {}).get('blocks', [])[:100]:
                    photo = block.get('data', {})
                    caption = club_words(photo.get('caption'))
                    if photo.get('type') != 'backstage-photo' or not re.search(r'\b(?:taca|trofeu|campeao|campeonato|titulo)\b', caption) or not any(world_club_mention(photo.get('caption', ''), club, provided=True) if club in WORLD_BY_ID else direct_club_mention(photo.get('caption', ''), club) for club in item.get('clubIds', [])):
                        continue
                    file = photo.get('file', {})
                    size = file.get('sizes', {}).get('large_1024', {}).get('landscape', {})
                    url = image_url(size.get('url'), SOURCE_BY_ID['ge'])
                    credit = image_credit(photo.get('rightsHolder'))
                    if url and credit and substantial_image(size.get('width'), size.get('height'), required=True) and not re.search(r'/internal_photos/bs/(?:19\d\d|20\d\d)/', url).group(0).endswith('/'+event_date[:4]+'/'):
                        continue
                    if url and credit and substantial_image(size.get('width'), size.get('height'), required=True):
                        return url, credit
    except (ValueError, KeyError, TypeError, AttributeError, UnicodeError):
        return None, None
    return None, None


def article_image(data, item):
    """An exact article's image; never another story, generic share art or author."""
    source = SOURCE_BY_ID["ge"]
    canonical = canonical_url(item.get("url"), source)
    if item.get("sourceId") != "ge" or not canonical or not isinstance(data, bytes) or len(data) > ARTICLE_MAX_BYTES:
        return None, None
    parser = ArticleImageMetadata()
    try:
        parser.feed(data.decode("utf-8-sig", errors="strict"))
    except (UnicodeError, ValueError):
        return None, None
    if not parser.canonicals or any(canonical_url(value, source) != canonical for value in parser.canonicals + parser.og_urls):
        return None, None
    if MAJOR_MATCH_PATH.fullmatch(urlsplit(canonical).path):
        return completed_title_image(data, item)
    same_title = lambda value: bool(clean_title(value)) and club_words(re.sub(r"\s*\|\s*(?:ge|ge\.globo\.com)\s*$", "", clean_title(value), flags=re.I)) == club_words(item.get("title"))
    same_date = lambda value: (date := parse_date(value)) is not None and abs((date - parse_date(item["publishedAt"])).total_seconds()) <= 60
    articles = []
    def visit(value, depth=0):
        if depth > 10 or len(articles) > 30:
            return
        if isinstance(value, list):
            for child in value[:100]:
                visit(child, depth + 1)
        elif isinstance(value, dict):
            types = value.get("@type", [])
            types = [types] if isinstance(types, str) else types
            if isinstance(types, list) and any(str(kind).rsplit("/", 1)[-1] in {"NewsArticle", "ReportageNewsArticle"} for kind in types):
                articles.append(value)
            visit(value.get("@graph"), depth + 1)
    for script in parser.json_scripts:
        try:
            visit(json.loads(script))
        except (ValueError, RecursionError):
            pass
    verified = []
    for article in articles:
        identity = article.get("mainEntityOfPage") or article.get("url")
        if isinstance(identity, dict):
            identity = identity.get("@id") or identity.get("url")
        if identity and canonical_url(identity, source) != canonical:
            continue
        if same_title(article.get("headline")) and same_date(article.get("datePublished")):
            verified.append(article)
    # ge also publishes article identity in OG and its FIRST article date meta.
    # Later dates belonging to videos are ignored, as are dateModified values.
    visible_headline = "".join(parser.headline)
    title_verified = same_title(visible_headline) or bool(parser.og_titles) and all(same_title(title) for title in parser.og_titles)
    og_verified = title_verified and same_date(parser.publication)
    if not verified and not og_verified:
        return None, None
    def acceptable(value):
        url = image_url(value, source)
        if url and not re.search(r"(?:^|[/_.-])(?:placeholder|staticshare|default|no[-_]?image|sem[-_]?(?:foto|imagem)|logo[-_]?(?:ge|globo))(?:[/_.-]|$)", urlsplit(url).path, re.I):
            return url
        return None
    for article in verified:
        values = article.get("image", [])
        for value in values if isinstance(values, list) else [values]:
            meta = value if isinstance(value, dict) else {}
            candidate = acceptable(meta.get("contentUrl") or meta.get("url") if meta else value)
            if not candidate or not substantial_image(meta.get("width"), meta.get("height")):
                continue
            holder = meta.get("copyrightHolder")
            holder = holder.get("name") if isinstance(holder, dict) else holder
            credit = image_credit(meta.get("creditText")) or image_credit(holder)
            caption = meta.get("caption")
            match = re.search(r"(?:Foto|Cr[eé]dito|Imagem)\s*:\s*(.+)", caption, re.I) if isinstance(caption, str) else None
            return candidate, credit or (image_credit(match[1]) if match else None)
    if og_verified:
        for value in parser.og_images:
            if candidate := acceptable(value):
                for figure in parser.figures:
                    if image_reference(candidate) in figure["images"]:
                        match = re.search(r"(?:Foto|Cr[eé]dito|Imagem)\s*:\s*(.+)", " ".join(figure["caption"]), re.I)
                        if match:
                            return candidate, image_credit(match[1])
                return candidate, None
    return None, None


def _fetch_exact_html(url, *, topic=False):
    canonical = CUP_TOPIC_URL if topic and url == CUP_TOPIC_URL else canonical_url(url, SOURCE_BY_ID["ge"]) if not topic else None
    if not canonical or canonical != url:
        raise ValueError("invalid article URL")
    class SameArticleRedirect(HTTPRedirectHandler):
        def redirect_request(self, request, response, code, message, headers, new_url):
            if (new_url if topic else canonical_url(new_url, SOURCE_BY_ID["ge"])) != canonical:
                raise ValueError("different article redirect")
            return super().redirect_request(request, response, code, message, headers, new_url)
    request = Request(url, headers={"User-Agent": "CatimbaNews/1.0 (+https://catimbafutebol.com.br/)", "Accept": "text/html"})
    with build_opener(SameArticleRedirect()).open(request, timeout=8) as response:
        if (response.url if topic else canonical_url(response.url, SOURCE_BY_ID["ge"])) != canonical:
            raise ValueError("different article response")
        data = response.read(ARTICLE_MAX_BYTES + 1)
        if len(data) > ARTICLE_MAX_BYTES:
            raise ValueError("large article metadata response")
        return data


def fetch_article_metadata(url):
    return _fetch_exact_html(url)


def fetch_cup_index(url=CUP_TOPIC_URL):
    return _fetch_exact_html(url, topic=True)


class CupLinks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []

    def handle_starttag(self, tag, attributes):
        if tag.lower() == "a" and len(self.links) < 2000:
            href = dict(attributes).get("href")
            if isinstance(href, str):
                self.links.append(href)


def cup_article_links(data, now):
    if not isinstance(data, bytes) or len(data) > ARTICLE_MAX_BYTES:
        return []
    parser = CupLinks()
    try:
        parser.feed(data.decode("utf-8-sig", errors="strict"))
    except (UnicodeError, ValueError):
        return []
    links = {}
    for href in parser.links:
        if any(ord(char) < 32 or char.isspace() for char in href):
            continue
        absolute = urljoin(CUP_TOPIC_URL, href)
        try:
            split = urlsplit(absolute)
            canonical = canonical_url(absolute, SOURCE_BY_ID["ge"])
            date_match = re.search(r"/noticia/(\d{4})/(\d{2})/(\d{2})/", split.path)
            if not canonical or split.query or split.fragment or not date_match:
                continue
            date = datetime(*(int(value) for value in date_match.groups()), tzinfo=UTC).date()
            if not (now - timedelta(days=WINDOW_DAYS)).date() <= date <= now.date():
                continue
        except (ValueError, TypeError):
            continue
        links[canonical] = date
    return sorted(links, key=lambda url: ("/copa-do-brasil/" in url, links[url], url), reverse=True)[:8]


def cup_item_from_article(data, url, now):
    if not isinstance(data, bytes) or len(data) > ARTICLE_MAX_BYTES:
        return None
    parser = ArticleImageMetadata()
    try:
        parser.feed(data.decode("utf-8-sig", errors="strict"))
    except (UnicodeError, ValueError):
        return None
    if not parser.canonicals or any(canonical_url(value, SOURCE_BY_ID["ge"]) != url for value in parser.canonicals + parser.og_urls):
        return None
    title = "".join(parser.headline) or (parser.og_titles[0] if parser.og_titles else None)
    title = re.sub(r"\s*\|\s*(?:ge|ge\.globo\.com)\s*$", "", title, flags=re.I) if isinstance(title, str) else None
    description = parser.og_descriptions[0] if parser.og_descriptions else None
    # A topic page is discovery, never proof that every linked story is a Cup
    # preview. Require the exact article's own title/description to say so.
    context = club_words(str(title or "") + " " + str(description or ""))
    if "copa do brasil" not in context or not cup_decisive_context(context):
        return None
    item = item_from(title, url, parser.publication, SOURCE_BY_ID["ge"], now, brief=description)
    if not item or priority_category(item, now) not in {"postround", "cup-preview"}:
        return None
    image, credit = article_image(data, item)
    return {**item, "imageUrl": image, "imageCredit": credit}


def discover_cup_news(data, fetcher, now):
    def discover(url):
        try:
            return cup_item_from_article(fetcher(url), url, now)
        except Exception:
            return None
    with ThreadPoolExecutor(max_workers=4) as pool:
        return [item for item in pool.map(discover, cup_article_links(data, now)) if item is not None]


def bounded_article_fetcher(fetcher):
    """Share at most sixteen attempts and RAM-only responses across both stages."""
    cache, attempted, lock = {}, set(), Lock()
    def fetch(url):
        with lock:
            if url in cache:
                value = cache[url]
                if isinstance(value, Exception):
                    raise value
                return value
            if url in attempted or len(attempted) >= 16:
                raise ValueError("article request budget reached")
            attempted.add(url)
        try:
            value = fetcher(url)
            if not isinstance(value, bytes) or len(value) > ARTICLE_MAX_BYTES:
                raise ValueError("invalid article metadata response")
        except Exception as error:
            with lock:
                cache[url] = error
            raise
        with lock:
            cache[url] = value
        return value
    return fetch


def enrich_priority_images(items, fetcher, now=None):
    candidates = [item for item in priority_items(items, now) if item.get("sourceId") == "ge" and not item.get("imageUrl")][:16]
    def enrich(item):
        try:
            image, credit = article_image(fetcher(item["url"]), item)
            return item["id"], {**item, "imageUrl": image, "imageCredit": credit} if image else item
        except Exception:
            return item["id"], item
    with ThreadPoolExecutor(max_workers=4) as pool:
        changed = dict(pool.map(enrich, candidates))
    return [changed.get(item["id"], item) for item in items]


def select_items(items, *, now=None):
    unique = {}
    for item in items:
        prior = unique.get(item["id"])
        tags = sorted(set(item.get("clubIds", [])) | set(prior.get("clubIds", []) if prior else []))
        unique[item["id"]] = {**item, "clubIds": club_ids(item['url'], SOURCE_BY_ID[item['sourceId']], tags, title=item['title'])}
    ordered = sorted(unique.values(), key=lambda item: (item["publishedAt"], item["id"]), reverse=True)
    selected, selected_ids = [], set()
    # Reserve three stories for every covered club before assigning spare slots.
    # A final or a larger club must not crowd out lower divisions or regions.
    buckets = {club_id: [item for item in ordered if club_id in item.get("clubIds", [])][:CLUB_ITEMS] for club_id in CLUB_IDS}
    for club_id in CLUB_IDS:
        for item in buckets[club_id][:MIN_CLUB_ITEMS]:
            if item["id"] not in selected_ids:
                selected.append(item)
                selected_ids.add(item["id"])
    # Reserve verified-headline candidates after EVERY club's minimum. These
    # spare slots protect post-round facts from later routine training posts.
    for item in priority_items(ordered, now):
        if item["id"] not in selected_ids and len(selected) < MAX_ITEMS:
            selected.append(item)
            selected_ids.add(item["id"])
    # International club stories share the general regional allocation. They
    # must not disappear merely because a precise world-club ID was added.
    general = [item for item in ordered if not any(club_id in CLUB_IDS for club_id in item.get("clubIds", []))]
    # Apply quotas without making sparse regions reduce the general selection.
    general_selected = []
    for region, limit, football_minimum in GENERAL_REGION_QUOTAS:
        regional = [item for item in general if item["region"] == region]
        football = [item for item in regional if item["topic"] in {"futebol", "palmeiras"}][:football_minimum]
        football_ids = {item["id"] for item in football}
        # Reserve football within each existing regional quota. Other sports
        # keep the remaining slots; sparse desks still use the normal fallback.
        general_selected.extend((football + [item for item in regional if item["id"] not in football_ids])[:limit])
    seen_general = {item["id"] for item in general_selected}
    football_missing = max(0, sum(minimum for _, _, minimum in GENERAL_REGION_QUOTAS)
                           - sum(item["topic"] in {"futebol", "palmeiras"} for item in general_selected))
    spare_football = [item for item in general if item["id"] not in seen_general and item["topic"] in {"futebol", "palmeiras"}]
    general_selected.extend(spare_football[:football_missing])
    seen_general.update(item["id"] for item in general_selected)
    general_selected.extend(item for item in general if item["id"] not in seen_general)
    selected.extend([item for item in general_selected if item["id"] not in selected_ids][:max(0, min(GENERAL_ITEMS, MAX_ITEMS - len(selected)))])
    selected_ids.update(item["id"] for item in selected)
    for position in range(MIN_CLUB_ITEMS, CLUB_ITEMS):
        for club_id in CLUB_IDS:
            if len(selected) >= MAX_ITEMS:
                break
            if len(buckets[club_id]) > position:
                item = buckets[club_id][position]
                if item["id"] not in selected_ids:
                    selected.append(item)
                    selected_ids.add(item["id"])
    return sorted(selected[:MAX_ITEMS], key=lambda item: (item["publishedAt"], item["id"]), reverse=True)


def collect(previous=None, fetcher=fetch_source, now=None, *, club_feeds=(), editorial_feeds=EDITORIAL_FEEDS, image_fetcher=None, cup_index_fetcher=None):
    now = (now or datetime.now(UTC)).astimezone(UTC)
    previous = previous if isinstance(previous, dict) and previous.get("version") == 1 else {}
    source_rows = previous.get("sources") if isinstance(previous.get("sources"), list) else []
    old_sources = {source.get("id"): source for source in source_rows if isinstance(source, dict) and isinstance(source.get("id"), str)}
    merged = {}
    old_items = previous.get("items") if isinstance(previous.get("items"), list) else []
    for old in old_items:
        if not isinstance(old, dict):
            continue
        source = SOURCE_BY_ID.get(old.get("sourceId")) if isinstance(old.get("sourceId"), str) else None
        if source:
            valid = item_from(old.get("title"), old.get("url"), old.get("publishedAt"), source, now,
                              image=old.get("imageUrl"), credit=old.get("imageCredit"), saved_clubs=old.get("clubIds"), brief=old.get("sourceBrief"), author=old.get("author"))
            if valid:
                merged[valid["url"]] = valid
    statuses, publisher_statuses = [], {}
    def ingest(source):
        last = parse_date(old_sources.get(source["id"], {}).get("lastSuccessAt"))
        status = {key: source[key] for key in ("id", "name", "url")}
        status.update(lastSuccessAt=iso(last) if last and last <= now + timedelta(minutes=5) else None, error=None)
        fresh = []
        try:
            data = fetcher(source)
            if not isinstance(data, bytes) or len(data) > MAX_BYTES:
                raise ValueError("invalid response")
            fresh = parse_source(data, source, now)
            status["lastSuccessAt"] = iso(now)
        except HTTPError as error:
            status["error"] = f"Fonte indisponível (HTTP {error.code}). Últimas manchetes válidas preservadas."
        except Exception:
            status["error"] = "Não foi possível atualizar esta fonte. Últimas manchetes válidas preservadas."
        return source, status, fresh
    feeds = [*SOURCES, *editorial_feeds, *club_feeds]
    # Bounded parallel I/O keeps the catalogue's club feeds within the job's
    # time limit. The merge below stays deterministic in configured feed order.
    with ThreadPoolExecutor(max_workers=16) as pool:
        fetched = list(pool.map(ingest, feeds))
    feed_statuses = []
    for source, status, fresh in fetched:
        if source.get("clubId"):
            feed_statuses.append({"clubId": source["clubId"], "url": source["feed"],
                                  "available": not bool(status["error"])})
        else:
            publisher_statuses.setdefault(source["id"], []).append(status)
        for item in fresh:
            old = merged.get(item["url"])
            if old:
                tags = sorted(set(item["clubIds"]) | set(old.get("clubIds", [])))
                item["clubIds"] = club_ids(item['url'], SOURCE_BY_ID[item['sourceId']], tags, title=item['title'])
                if old.get("imageUrl"):
                    if not item["imageUrl"]:
                        item["imageUrl"], item["imageCredit"] = old["imageUrl"], old.get("imageCredit")
                    elif item["imageUrl"] == old["imageUrl"] and not item["imageCredit"]:
                        item["imageCredit"] = old.get("imageCredit")
            merged[item["url"]] = item
    # Optional bounded HTML discovery is enabled by the CLI, not implicitly by
    # tests/embedders. Responses stay in RAM; no article body is persisted.
    article_fetcher = bounded_article_fetcher(image_fetcher) if image_fetcher is not None else None
    if cup_index_fetcher is not None and article_fetcher is not None:
        try:
            discovered = discover_cup_news(cup_index_fetcher(CUP_TOPIC_URL), article_fetcher, now)
            publisher_statuses["ge"].append({"lastSuccessAt": iso(now), "error": None})
        except Exception:
            discovered = []
            publisher_statuses["ge"].append({"lastSuccessAt": None, "error": "O índice da Copa do Brasil não pôde ser atualizado. Últimas manchetes válidas preservadas."})
        for item in discovered:
            prior = merged.get(item["url"])
            if prior is not None:
                # The RSS facts win. Use HTML only for a matching article image.
                if (not prior.get("imageUrl") and item.get("imageUrl") and club_words(prior["title"]) == club_words(item["title"])
                        and prior["publishedAt"] == item["publishedAt"]):
                    prior = {**prior, "imageUrl": item["imageUrl"], "imageCredit": item.get("imageCredit")}
                merged[item["url"]] = prior
            else:
                merged[item["url"]] = item
    # Several feeds belong to ge, but the public status contract remains one
    # row per reviewed publisher. A partial outage must not erase good feeds.
    for source in SOURCES:
        rows = publisher_statuses[source["id"]]
        status = {key: source[key] for key in ("id", "name", "url")}
        errors = [row["error"] for row in rows if row["error"]]
        status.update(lastSuccessAt=max((row["lastSuccessAt"] for row in rows if row["lastSuccessAt"]), default=None),
                      error=(errors[0] if len(errors) == len(rows) else "Parte dos feeds desta fonte não pôde ser atualizada. Últimas manchetes válidas preservadas.") if errors else None)
        statuses.append(status)
    selected = select_items(list(merged.values()), now=now)
    if article_fetcher is not None:
        selected = enrich_priority_images(selected, article_fetcher, now)
    return {"version": 1, "updatedAt": iso(now), "windowDays": WINDOW_DAYS, "maxItems": MAX_ITEMS,
            "sources": statuses, "clubFeeds": feed_statuses, "items": selected}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "news-data.json")
    args = parser.parse_args()
    previous = None
    if args.output.exists() and args.output.stat().st_size <= MAX_BYTES:
        try:
            previous = json.loads(args.output.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            pass
    result = collect(previous, club_feeds=CLUB_FEEDS, image_fetcher=fetch_article_metadata, cup_index_fetcher=fetch_cup_index)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(args.output.suffix + ".tmp")
    serialized = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if len(serialized.encode("utf-8")) > MAX_BYTES:
        raise ValueError("news selection exceeds the shared payload limit")
    temporary.write_text(serialized, encoding="utf-8")
    temporary.replace(args.output)
    print(f"Notícias: {len(result['items'])} manchetes válidas, {sum(bool(source['error']) for source in result['sources'])} fonte(s) indisponível(is).")


if __name__ == "__main__":
    main()
