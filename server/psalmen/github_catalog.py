"""GitHub Contents API for the small JSON catalog. Audio stays local."""
import base64
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from fastapi import HTTPException
from pydantic import BaseModel, Field


class GitHubTarget(BaseModel):
    repository: str = Field(pattern=r'^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')
    branch: str = Field(default='main', min_length=1, max_length=200)


def contents(target, method='GET', payload=None):
    url = f'https://api.github.com/repos/{target.repository}/contents/psalmen.json'
    if method == 'GET':
        url += '?ref=' + quote(target.branch, safe='')
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'Psalmen-Studio', 'X-GitHub-Api-Version': '2022-11-28'}
    token = os.environ.get('GITHUB_TOKEN')
    if token:
        headers['Authorization'] = 'Bearer ' + token
    if payload is not None:
        headers['Content-Type'] = 'application/json'
    request = Request(url, method=method, headers=headers, data=json.dumps(payload).encode() if payload is not None else None)
    try:
        with urlopen(request, timeout=30) as response:
            return json.load(response)
    except HTTPError as error:
        if error.code == 404:
            raise HTTPException(404, 'Repository, Branch oder psalmen.json nicht gefunden. Private Repositories benötigen GITHUB_TOKEN auf dem Server.')
        if error.code in (409, 422):
            raise HTTPException(409, 'GitHub konnte den Katalog nicht speichern. Prüfe den Branch und lade den aktuellen Katalog erneut.')
        raise HTTPException(502, f'GitHub meldet HTTP {error.code}. Bitte Zugriff und Token prüfen.')
    except (URLError, TimeoutError):
        raise HTTPException(502, 'GitHub ist derzeit nicht erreichbar.')


def load(target):
    data = contents(target)
    try:
        entries = json.loads(base64.b64decode(data['content']))
        if not isinstance(entries, list) or not all(isinstance(item, dict) for item in entries):
            raise ValueError()
        return entries
    except (KeyError, ValueError):
        raise HTTPException(400, 'psalmen.json enthält keinen gültigen Katalog.')


def save(target, rows):
    if not os.environ.get('GITHUB_TOKEN'):
        raise HTTPException(400, 'Zum Speichern muss GITHUB_TOKEN auf dem Server gesetzt sein. Alternativ den Katalog als JSON exportieren.')
    payload = {'message': 'Update Psalmen Studio catalog', 'branch': target.branch, 'content': base64.b64encode(json.dumps(rows, ensure_ascii=False, indent=2).encode()).decode()}
    try:
        payload['sha'] = contents(target)['sha']
    except HTTPException as error:
        if error.status_code != 404:
            raise
    contents(target, method='PUT', payload=payload)
    return {'saved': len(rows)}
