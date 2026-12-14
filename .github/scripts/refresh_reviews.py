"""Refresh public review excerpts for the two verified business listings."""
import argparse
import ast
import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen

SOURCES = {
    'yandex': ('49930768969', 'https://yandex.ru/maps/org/karat_servis/49930768969/reviews/?ranking=by_time'),
    'twogis': ('70000001059851057', 'https://2gis.ru/kazan/firm/70000001059851057/tab/reviews'),
}

def download(url):
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ru-RU,ru;q=0.9'})
    with urlopen(request, timeout=22) as response:
        return response.read(12_000_000).decode('utf-8')

def objects(value):
    if isinstance(value, dict):
        yield value
        for item in value.values():
            yield from objects(item)
    elif isinstance(value, list):
        for item in value:
            yield from objects(item)

def snapshot(source):
    firm, url = SOURCES[source]
    html = download(url)
    if source == 'yandex':
        match = re.search(r'<script type="application/json" class="state-view">(.*?)</script>', html, re.S)
        if not match:
            raise ValueError('review data unavailable')
        state = json.loads(match[1])
    else:
        match = re.search(r"var __REACT_QUERY_STATE__\s*=\s*JSON\.parse\(('(?:\\.|[^'\\])*')\)", html)
        if not match:
            raise ValueError('review data unavailable')
        state = json.loads(ast.literal_eval(match[1]))
    found = {}
    for item in objects(state):
        if source == 'yandex':
            if str(item.get('businessId')) != firm or not item.get('reviewId'):
                continue
            author = item.get('author', {}).get('name')
            date = item.get('updatedTime')
            key = item['reviewId']
        else:
            entity = item.get('object')
            if not isinstance(entity, dict) or str(entity.get('id')) != firm or item.get('is_hidden') or 'rating' not in item:
                continue
            author = (item.get('user') or {}).get('name')
            date = item.get('date_created')
            key = item.get('id')
        body = ' '.join((item.get('text') or '').split())
        if not (body and author and date and key):
            continue
        if len(body) > 160:
            body = body[:160].rsplit(' ', 1)[0].rstrip('.,') + '…'
        datetime.fromisoformat(date.replace('Z', '+00:00'))
        found[key] = dict(author=author, date=date, text=body)
    if not found:
        raise ValueError('no dated reviews for the selected business')
    return sorted(found.values(), key=lambda row: datetime.fromisoformat(row['date'].replace('Z','+00:00')), reverse=True)[:6]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('output', type=Path)
    parser.add_argument('--previous')
    args = parser.parse_args()
    feeds = json.loads(args.output.read_text('utf8')) if args.output.exists() else {}
    if args.previous:
        try:
            previous = json.loads(download(args.previous))
            for source in SOURCES:
                if isinstance(previous.get(source), list) and previous[source]:
                    feeds[source] = previous[source]
        except (OSError, ValueError):
            pass
    successes = 0
    for source in SOURCES:
        for attempt in range(2):
            try:
                fresh = snapshot(source)
            except (OSError, ValueError, SyntaxError) as error:
                if not attempt:
                    time.sleep(2)
                    continue
                print(f'::warning::{source}: {type(error).__name__}; keeping the previous snapshot.')
            else:
                feeds[source] = fresh
                successes += 1
                print(f'{source}: {len(fresh)} reviews, newest {fresh[0]["date"][:10]}')
            break
    if not all(feeds.get(source) for source in SOURCES):
        sys.exit('Could not initialize both review sources.')
    args.output.write_text(json.dumps(feeds, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    if not successes:
        print('::warning::Both public sources are unavailable on this run.')

if __name__ == '__main__':
    main()
