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
import unicodedata
from urllib.error import HTTPError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

UTC = timezone.utc
WINDOW_DAYS = 7
MAX_ITEMS = 1800
GENERAL_ITEMS = 60
MIN_CLUB_ITEMS = 3
CLUB_ITEMS = 6
MAX_BYTES = 4_000_000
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
                                     "futebol/futebol-internacional/", "futebol/libertadores/"))
GENERAL_REGION_QUOTAS = (("brasil", 24, 18), ("america-do-sul", 12, 9), ("mundo", 24, 18))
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
    if source["id"] == "ge" and ("/noticia/" not in url.path or not url.path.endswith(".ghtml")):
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
                or not re.search(r"\.(?:jpe?g|png|webp|gif|avif)$", url.path, re.I)):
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
    parser.feed(value)
    text = " ".join("".join(parser.parts).split())
    text = "".join(character for character in text if character.isprintable())
    return " ".join(text.split()[:25])[:500] or None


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
        item = item_from(entry.findtext("title"), entry.findtext("link"), entry.findtext("pubDate"), source, now, image=image, credit=credit,
                         brief=entry.findtext("description"), author=entry.findtext("{http://purl.org/dc/elements/1.1/}creator") or entry.findtext("author"))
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


def select_items(items):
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
    selected.extend(general_selected[:GENERAL_ITEMS])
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


def collect(previous=None, fetcher=fetch_source, now=None, *, club_feeds=(), editorial_feeds=EDITORIAL_FEEDS):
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
    # Several feeds belong to ge, but the public status contract remains one
    # row per reviewed publisher. A partial outage must not erase good feeds.
    for source in SOURCES:
        rows = publisher_statuses[source["id"]]
        status = {key: source[key] for key in ("id", "name", "url")}
        errors = [row["error"] for row in rows if row["error"]]
        status.update(lastSuccessAt=max((row["lastSuccessAt"] for row in rows if row["lastSuccessAt"]), default=None),
                      error=(errors[0] if len(errors) == len(rows) else "Parte dos feeds desta fonte não pôde ser atualizada. Últimas manchetes válidas preservadas.") if errors else None)
        statuses.append(status)
    selected = select_items(list(merged.values()))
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
    result = collect(previous, club_feeds=CLUB_FEEDS)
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
