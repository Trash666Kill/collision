#!/usr/bin/env python3
"""Agente de presença do Collision.

Faz ping nas faixas do lab, junta os MACs que aparecerem (tabela ARP do Linux e,
opcionalmente, o arquivo de concessões do Kea) e grava quem respondeu no Supabase
pela função registrar_presenca. Só usa a biblioteca padrão do Python 3.9+.

Configuração por variáveis de ambiente (veja collision-agente.env.example):
  COLLISION_URL        https://xxxx.supabase.co
  COLLISION_KEY        chave pública (sb_publishable_... ou anon)
  COLLISION_EMAIL      usuário criado para o agente em Authentication → Users
  COLLISION_PASSWORD   senha desse usuário
  COLLISION_REDES      faixas separadas por espaço (padrão: as ativas do plano)
  COLLISION_KEA_LEASES caminho do kea-leases4.csv (opcional)
  COLLISION_PARALELO   pings simultâneos (padrão 128)

Uso:  collision-agente.py            varre e grava
      collision-agente.py --teste    varre e só mostra o que gravaria
"""
import argparse
import concurrent.futures
import csv
import ipaddress
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

REDES_PADRAO = '10.64.12.0/22 10.64.16.0/22 10.64.20.0/22 10.64.200.0/24'
MAC_RE = re.compile(r'^([0-9a-f]{2}:){5}[0-9a-f]{2}$')


def log(msg):
    print(msg, file=sys.stderr, flush=True)


def enderecos(redes):
    """Todos os IPs utilizáveis das faixas (sem rede e broadcast)."""
    ips = []
    for r in redes.split():
        ips.extend(str(ip) for ip in ipaddress.ip_network(r, strict=False).hosts())
    return ips


def responde(ip):
    r = subprocess.run(['ping', '-n', '-c', '1', '-W', '1', ip],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return r.returncode == 0


def macs_arp():
    """IP → MAC a partir da tabela de vizinhos do Linux (preenchida pelos pings)."""
    try:
        out = subprocess.run(['ip', '-4', 'neigh'], capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return {}
    macs = {}
    for linha in out.splitlines():
        p = linha.split()
        if 'lladdr' in p and p[-1] not in ('FAILED', 'INCOMPLETE'):
            mac = p[p.index('lladdr') + 1].lower()
            if MAC_RE.match(mac):
                macs[p[0]] = mac
    return macs


def macs_kea(caminho):
    """IP → MAC das concessões válidas do Kea (memfile CSV)."""
    if not caminho or not os.path.exists(caminho):
        return {}
    agora, macs = time.time(), {}
    with open(caminho, newline='') as f:
        for row in csv.DictReader(f):
            try:
                valido = int(row.get('expire', 0)) > agora and row.get('state', '0') == '0'
            except ValueError:
                continue
            mac = (row.get('hwaddr') or '').lower()
            if valido and MAC_RE.match(mac):
                macs[row['address']] = mac   # a última linha de cada IP é a mais recente
    return macs


def http(url, corpo, cabecalhos):
    req = urllib.request.Request(url, data=json.dumps(corpo).encode(), method='POST',
                                 headers={'Content-Type': 'application/json', **cabecalhos})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or 'null')
    except urllib.error.HTTPError as e:
        raise SystemExit(f'Erro {e.code} em {url}: {e.read().decode(errors="replace")[:300]}')
    except urllib.error.URLError as e:
        raise SystemExit(f'Sem conexão com {url}: {e.reason}')


def main():
    ap = argparse.ArgumentParser(description='Agente de presença do Collision')
    ap.add_argument('--teste', action='store_true', help='não grava; só mostra o resultado')
    args = ap.parse_args()

    env = os.environ.get
    redes = env('COLLISION_REDES') or REDES_PADRAO
    paralelo = int(env('COLLISION_PARALELO') or 128)

    ips = enderecos(redes)
    inicio = time.time()
    with concurrent.futures.ThreadPoolExecutor(max_workers=paralelo) as ex:
        vivos = [ip for ip, ok in zip(ips, ex.map(responde, ips)) if ok]
    macs = {**macs_kea(env('COLLISION_KEA_LEASES')), **macs_arp()}   # ARP é mais atual que a concessão
    itens = [{'ip': ip, 'mac': macs.get(ip, ''), 'fonte': 'ping'} for ip in vivos]
    log(f'{len(vivos)} de {len(ips)} endereços responderam em {time.time() - inicio:.0f}s')

    if args.teste:
        print(json.dumps(itens, indent=2))
        return

    faltando = [v for v in ('COLLISION_URL', 'COLLISION_KEY', 'COLLISION_EMAIL', 'COLLISION_PASSWORD') if not env(v)]
    if faltando:
        raise SystemExit('Faltam variáveis: ' + ', '.join(faltando))
    url, chave = env('COLLISION_URL').rstrip('/'), env('COLLISION_KEY')
    sessao = http(f'{url}/auth/v1/token?grant_type=password',
                  {'email': env('COLLISION_EMAIL'), 'password': env('COLLISION_PASSWORD')},
                  {'apikey': chave})
    gravados = http(f'{url}/rest/v1/rpc/registrar_presenca', {'itens': itens},
                    {'apikey': chave, 'Authorization': f'Bearer {sessao["access_token"]}'})
    log(f'{gravados} registros de presença gravados')


if __name__ == '__main__':
    main()
