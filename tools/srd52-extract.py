#!/usr/bin/env python3
"""Estrae il compendio del modulo SRD 5.2 dal PDF ufficiale dell'SRD 5.2.1.

Uso (serve PyMuPDF: pip install pymupdf):

    python3 tools/srd52-extract.py SRD_CC_v5.2.1.pdf modules/srd52/compendium

I file escono compressi (.json.gz): per leggerli, gunzip -c monsters.json.gz.

Il PDF si scarica da https://www.dndbeyond.com/srd (licenza CC-BY-4.0).
Lo script legge testo e caratteri del PDF, riconosce titoli, blocchi
statistiche, incantesimi e oggetti, e scrive un file JSON per raccolta.
Non è usato dal programma: serve solo a rigenerare i dati.

La traduzione italiana sta in tools/srd52-it/ (un file per raccolta, regole in
GLOSSARIO.md): lo script la unisce al testo inglese, { "en": …, "it": … }.
"""
import gzip
import json
import os
import re
import sys

import pymupdf

# ---------------------------------------------------------------- righe

def load_lines(path):
    doc = pymupdf.open(path)
    out = []
    for pno in range(doc.page_count):
        page = doc[pno]
        half = page.rect.width / 2 - 10
        for b in page.get_text('dict')['blocks']:
            if b['type'] != 0:
                continue
            for l in b['lines']:
                sp = [s for s in l['spans'] if s['text']]
                if not sp:
                    continue
                base = sp[0]['origin'][1]
                if base > 735:  # piè di pagina
                    continue
                x0 = l['bbox'][0]
                out.append({
                    'p': pno + 1, 'x': x0, 'b': base, 'col': 0 if x0 < half else 1,
                    'spans': [{'t': s['text'], 'f': s['font'], 's': round(s['size'], 1), 'y': s['origin'][1],
                               'x0': s['bbox'][0], 'x1': s['bbox'][2]} for s in sp],
                })
    out.sort(key=lambda l: (l['p'], l['col'], round(l['b'], 0), l['x']))
    return out


def text(l):
    out, y = '', None
    for s in l['spans']:
        t = s['t']
        if y is not None and abs(s['y'] - y) > 3 and not t.startswith(' ') and not out.endswith(' '):
            t = ' ' + t
        y = s['y']
        out += t
    return re.sub(r' +', ' ', out.replace('\xa0', ' ').replace('\t', ' ')).strip()


def head(l):
    s = l['spans'][0]
    return s['s'] if s['f'].startswith('GillSans-SemiBold') and s['s'] >= 10.4 else 0


def font(l):
    return l['spans'][0]['f']


def pages(lines, p0, p1):
    return [l for l in lines if p0 <= l['p'] <= p1]

# ---------------------------------------------------------------- testo → markdown ridotto

def style(f):
    if 'BoldItalic' in f or 'Bold' in f or ('SemiBold' in f and 'SC' not in f):
        return 'b'
    if 'Italic' in f:
        return 'i'
    return ''


def is_table(l):
    f, s = font(l), l['spans'][0]['s']
    return f.startswith('GillSans') and s in (9.2, 9.5) and not f.endswith('Italic') or \
        f == 'GillSans-Italic' and s == 9.5


def inline(spans):
    """Spans → markdown con **grassetto** e *corsivo*."""
    parts = []
    y = None
    for s in spans:
        t = s['t'].replace('\xa0', ' ').replace('\t', ' ')
        # più righe visive dentro la stessa riga del PDF: serve uno spazio
        if y is not None and abs(s.get('y', y) - y) > 3 and not t.startswith(' '):
            t = ' ' + t
        y = s.get('y', y)
        st = style(s['f'])
        if parts and parts[-1][0] == st:
            parts[-1][1] += t
        else:
            parts.append([st, t])
    out = ''
    for st, t in parts:
        core = t.strip()
        if not st or not core:
            out += t
            continue
        lead = t[:len(t) - len(t.lstrip())]
        trail = t[len(t.rstrip()):]
        mark = '**' if st == 'b' else '*'
        out += lead + mark + core + mark + trail
    return out


def join_lines(rows):
    """Unisce le righe di un paragrafo togliendo la sillabazione."""
    out = ''
    for r in rows:
        r = r.strip()
        if not out:
            out = r
        elif re.search(r'[a-z]-$', out) and re.match(r'[a-z]', r):
            out = out[:-1] + r
        elif out.endswith('—') or out.endswith('/'):
            out += r
        else:
            out += ' ' + r
    # stesso stile spezzato fra due righe: *after* *another* → *after another*
    out = re.sub(r'(?<=[^\s*])\*\* \*\*(?=[^\s*])', ' ', out)
    out = re.sub(r'(?<=[^\s*])\* \*(?=[^\s*])', ' ', out)
    # sillabazione rimasta dentro un corsivo o un grassetto: *Dex- terity* → *Dexterity*
    out = re.sub(r'([a-z])- (?!(?:or|and|to|nor)\b)([a-z])', r'\1\2', out)
    return re.sub(r'  +', ' ', out).strip()


def table_md(rows):
    """Righe di tabella (gruppi di celle con la stessa linea di base) → tabella markdown."""
    if not rows:
        return ''
    hdr = rows[0]
    xs = [c['x'] for c in hdr]
    names = [c['t'] for c in hdr]
    body = []
    prev_b = 0
    for r in rows[1:]:
        r.sort(key=lambda c: c['x'])
        if [c['t'] for c in r] == names:  # intestazione ripetuta nella colonna accanto
            continue
        cells = [''] * len(xs)
        for c in r:
            i = min(range(len(xs)), key=lambda k: abs(xs[k] - c['x']) if c['x'] >= xs[k] - 6 else 999)
            cells[i] = (cells[i] + ' ' + c['t']).strip()
        # riga che continua la cella di sopra (testo andato a capo)
        filled = sum(1 for c in cells if c)
        if body and (not cells[0] or filled == 1 and len(xs) > 1) and r[0]['b'] - prev_b < 13:
            for i, c in enumerate(cells):
                if c:
                    body[-1][i] = join_lines([body[-1][i], c])
        else:
            body.append(cells)
        prev_b = r[0]['b']
    esc = lambda s: s.replace('|', '/')
    md = '| ' + ' | '.join(esc(c['t']) for c in hdr) + ' |\n|' + '---|' * len(hdr) + '\n'
    md += ''.join('| ' + ' | '.join(esc(c) for c in r) + ' |\n' for r in body)
    return md


def to_md(lines, skip=None):
    """Righe del corpo di una voce → markdown: paragrafi, titoletti, elenchi, tabelle."""
    blocks, para, trows = [], [], []

    def flush():
        nonlocal para, trows
        if para:
            blocks.append(join_lines(para))
            para = []
        if trows:
            blocks.append(table_md(trows))
            trows = []

    i = 0
    while i < len(lines):
        l = lines[i]
        i += 1
        t = text(l)
        if not t or (skip and skip(l)):
            continue
        h = head(l)
        if h == 14.8 and i < len(lines) and font(lines[i]) == 'Optima-Italic':
            # blocco statistiche dentro una voce (es. la creatura evocata da un incantesimo)
            j = i + 1
            while j < len(lines) and (font(lines[j]).startswith('Optima') or font(lines[j]).startswith('GillSans') and head(lines[j]) < 12
                                      and not is_table(lines[j]) or text(lines[j]) in SECTIONS):
                j += 1
            flush()
            m = statblock(lines[i - 1:j], '', loose=True)
            blocks.append('### ' + m['name'] + '\n\n' + statblock_md(m))
            i = j
            continue
        if h and h < 12 or (h == 12 and False):
            flush()
            blocks.append('#### ' + t)
            continue
        if h >= 12:
            flush()
            blocks.append('### ' + t)
            continue
        if is_table(l):
            if para:
                blocks.append(join_lines(para))
                para = []
            # una riga del PDF può contenere più celle: si separano dove c'è uno spazio largo
            cells, cur = [], None
            for sp in l['spans']:
                if cur and sp['x0'] - cur['x1'] > 6 and sp['t'].strip():
                    cells.append(cur)
                    cur = None
                if cur is None:
                    if not sp['t'].strip():
                        continue
                    cur = {'x': sp['x0'], 'x1': sp['x1'], 'b': l['b'], 't': '', 'col': l['col']}
                cur['t'] += sp['t'].replace('\t', ' ').replace('\xa0', ' ')
                cur['x1'] = sp['x1']
            if cur:
                cells.append(cur)
            for c in cells:
                c['t'] = re.sub(r' +', ' ', c['t']).strip()
                c['x'] -= 63 if c['col'] == 0 else 313.5
            if trows and abs(trows[-1][0]['b'] - l['b']) < 2.5 and trows[-1][0]['col'] == l['col']:
                trows[-1].extend(cells)
            elif cells:
                trows.append(cells)
            continue
        if trows:
            blocks.append(table_md(trows))
            trows = []
        raw = l['spans'][0]['t']
        bullet = raw.lstrip().startswith('•')
        if bullet:
            flush()
            sp = [dict(s) for s in l['spans']]
            sp[0]['t'] = sp[0]['t'].lstrip().lstrip('•')
            para = ['- ' + inline(sp).strip()]
            continue
        first = next((s for s in l['spans'] if s['t'].strip()), l['spans'][0])
        entry_title = style(first['f']) == 'b' and re.search(r'[.:]$', first['t'].strip())
        if raw.startswith('\t') or raw.startswith(' \t') or 'BoldItalic' in first['f'] or entry_title:
            flush()
        para.append(inline(l['spans']))
    flush()
    md = '\n\n'.join(b.strip() for b in blocks if b.strip())
    return md

# ---------------------------------------------------------------- dadi cliccabili

DICE = re.compile(r'(?<![\w\[|])(\d+d\d+)((?:\s*[+−-]\s*\d+(?!d))?)(?![\w\]])')


def norm(expr):
    return re.sub(r'\s+', '', expr.replace('−', '-'))


def dice(md):
    """1d6 + 2 → [[1d6+2|1d6 + 2]]; +4 dopo "Attack Roll:" → [[1d20+4|+4]]."""
    md = re.sub(r'(Attack Roll:\*?\*?\s*)([+−-]\d+)', lambda m: m.group(1) + '[[1d20' + norm(m.group(2)) + '|' + m.group(2) + ']]', md)
    def rep(m):
        shown = m.group(0)
        expr = norm(shown)
        return f'[[{expr}]]' if expr == shown else f'[[{expr}|{shown}]]'
    return DICE.sub(rep, md)


def slug(s):
    s = s.lower().replace('’', '').replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')

# ---------------------------------------------------------------- mostri

ABIL = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']
SECTIONS = {'Traits': 'traits', 'Actions': 'actions', 'Bonus Actions': 'bonus', 'Reactions': 'reactions', 'Legendary Actions': 'legendary'}


def num(s):
    return int(s.replace('−', '-').replace('+', ''))


def monsters(lines, group_of):
    """Blocchi statistiche: titolo da 14,8 punti seguito dalla riga del tipo in corsivo."""
    out = []
    starts = [i for i, l in enumerate(lines)
              if head(l) == 14.8 and i + 1 < len(lines) and font(lines[i + 1]) == 'Optima-Italic']
    for k, i in enumerate(starts):
        end = starts[k + 1] if k + 1 < len(starts) else len(lines)
        body = lines[i:end]
        # il blocco finisce dove ricomincia il testo normale (titoli di gruppo, introduzioni)
        for j, l in enumerate(body[2:], 2):
            if head(l) >= 18 or font(l).startswith('Cambria') or head(l) == 14:
                body = body[:j]
                break
        out.append(statblock(body, group_of(body[0])))
    return out


def statblock(body, group, loose=False):
    name = text(body[0])
    kind = text(body[1])
    m = {'name': name, 'kind': kind}
    props, sects, cur = {}, {}, None
    abil_text = ''
    rest = body[2:]
    for l in rest:
        t = text(l)
        f = font(l)
        if f.startswith('GillSans') and l['spans'][0]['s'] in (9.8, 6.0, 6.8) or re.fullmatch(r'[+−-]?\d+', t):
            abil_text += ' ' + ''.join(s['t'] for s in l['spans'])
            continue
        if f == 'GillSans' and l['spans'][0]['s'] == 12.0 and t in SECTIONS:
            cur = SECTIONS[t]
            sects[cur] = []
            continue
        if cur is None and f == 'Optima-Bold':
            key = l['spans'][0]['t'].strip()
            if key:
                props[key] = t[len(key):].strip()
                last = key
            continue
        if cur is None and f.startswith('Optima'):
            # proprietà andata a capo (es. HP lunghi) o riga AC/Initiative spezzata
            if 'Initiative' in t and 'AC' in props:
                props['Initiative'] = t.split('Initiative', 1)[1].strip()
            elif props:
                props[last] = (props[last] + ' ' + t).strip()
            continue
        if cur:
            sects[cur].append(l)
    # AC e iniziativa stanno sulla stessa riga
    ac = props.get('AC', '')
    if 'Initiative' in ac:
        ac, ini = ac.split('Initiative', 1)
        props['Initiative'] = ini.strip()
    m['ac_text'] = ac.strip()
    abil_text = abil_text.replace('\t', ' ').replace('\xa0', ' ')
    abil_text = re.sub(r'MOD\s*SAVE', ' ', abil_text)
    scores = {}
    for a, sc, mod, save in re.findall(r'(Str|Dex|Con|Int|Wis|Cha)\s+(\d+)\s+([+−-]?\d+)\s+([+−-]?\d+)', abil_text):
        scores[a] = (int(sc), num(mod), num(save))
    if len(scores) != 6 and not loose:
        raise ValueError(f'{name}: caratteristiche non trovate: {abil_text!r}')
    m['scores'] = scores
    m['props'] = props
    m['sections'] = {k: to_md(v) for k, v in sects.items()}
    m['group'] = group
    return m


def plain(md):
    """Markdown ridotto → testo semplice (per i campi di testo delle schede)."""
    md = re.sub(r'\[\[[^|\]]*\|([^\]]*)\]\]', r'\1', md)
    md = re.sub(r'\[\[([^\]]*)\]\]', r'\1', md)
    return md.replace('**', '').replace('*', '')


def first_int(s, default=0):
    m = re.search(r'\d[\d,]*', s or '')
    return int(m.group(0).replace(',', '')) if m else default


SIGN = lambda n: ('+' if n >= 0 else '−') + str(abs(n))


def monster_entry(m):
    p = m['props']
    sc = m['scores']
    cr_m = re.match(r'([\d/]+)\s*\(XP ([\d,]+)(.*?)PB \+(\d+)\)', p['CR'])
    cr, xp, pb = (cr_m.group(1), int(cr_m.group(2).replace(',', '')), int(cr_m.group(4))) if cr_m else (p['CR'], 0, 2)
    ini = re.match(r'([+−-]\d+)', p['Initiative'])
    ini = num(ini.group(1)) if ini else sc['Dex'][1]
    hp_roll = re.search(r'\(([^)]*d[^)]*)\)', p['HP'])
    resist = '; '.join(f'{k}: {p[k]}' for k in ('Vulnerabilities', 'Resistances', 'Immunities') if p.get(k))
    data = {
        'name': m['name'], 'kind': m['kind'],
        'ac': first_int(m['ac_text'], 10), 'initBonus': ini - sc['Dex'][1],
        'hp': first_int(p['HP']), 'hpMax': first_int(p['HP']),
        'hpRoll': norm(hp_roll.group(1)) if hp_roll else '',
        'speed': p['Speed'], 'pb': pb, 'cr': cr, 'xp': xp,
        'skills': p.get('Skills', ''), 'resist': resist,
        'senses': p.get('Senses', ''), 'languages': p.get('Languages', ''),
    }
    for a in ABIL:
        k = a.lower()
        score, mod, save = sc[a]
        data[k] = score
        if save != mod:
            data[k + 'SaveProf'] = True
    attacks = []
    for name, rest in re.findall(r'\*\*([^*]+?)\.\*\* (\*[^*]*Attack Roll:\*[^\n]*)', m['sections'].get('actions', '')):
        atk = re.search(r'Attack Roll:\*\s*([+−-]\d+)', rest)
        dmg = re.search(r'\*Hit:\*\s*\d+\s*\(([^)]+)\)\s*(\w+)', rest)
        if not atk:
            continue
        attacks.append({'name': name, 'atk': atk.group(1).replace('−', '-').lstrip('+'),
                        'dmg': norm(dmg.group(1)) if dmg else '', 'notes': dmg.group(2) if dmg else ''})
    if attacks:
        data['attacks'] = attacks
    for key in ('traits', 'actions', 'bonus', 'reactions', 'legendary'):
        if m['sections'].get(key):
            data[key] = plain(m['sections'][key])

    size_type = re.match(r'(\w+(?: or \w+)?) ([^,(]+)', m['kind'])
    tags = ['cr-' + cr.replace('/', '-')]
    if size_type:
        tags.append(size_type.group(2).strip().split(' ')[0].lower())
    return {
        'id': slug(m['name']), 'name': m['name'],
        'summary': f'{m["kind"].split(",")[0]} · CR {cr}',
        'tags': tags, 'group': m['group'], 'data': data, 'text': statblock_md(m),
        'size': {'Large': 2, 'Huge': 3, 'Gargantuan': 4}.get(m['kind'].split(' ')[0], 1),
    }


def statblock_md(m):
    p, sc = m['props'], m['scores']
    ini = re.match(r'([+−-]\d+)', p.get('Initiative', ''))
    sg = lambda n: '[[1d20' + SIGN(n).replace('−', '-') + '|' + SIGN(n) + ']]'
    rows = [f'*{m["kind"]}*',
            f'**AC** {m["ac_text"]}' + (f' · **Initiative** [[1d20{SIGN(num(ini.group(1))).replace("−", "-")}|{p["Initiative"]}]]' if ini else ''),
            f'**HP** {dice(p.get("HP", ""))} · **Speed** {p.get("Speed", "")}']
    if len(sc) == 6:
        rows.append('| | Str | Dex | Con | Int | Wis | Cha |\n|---|---|---|---|---|---|---|\n'
                    + '| Score | ' + ' | '.join(str(sc[a][0]) for a in ABIL) + ' |\n'
                    + '| Mod | ' + ' | '.join(sg(sc[a][1]) for a in ABIL) + ' |\n'
                    + '| Save | ' + ' | '.join(sg(sc[a][2]) for a in ABIL) + ' |')
    for k in ('Skills', 'Vulnerabilities', 'Resistances', 'Immunities', 'Gear', 'Senses', 'Languages', 'CR'):
        if p.get(k):
            rows.append(f'**{k}** {p[k]}')
    titles = {'traits': 'Traits', 'actions': 'Actions', 'bonus': 'Bonus Actions', 'reactions': 'Reactions', 'legendary': 'Legendary Actions'}
    for key, title in titles.items():
        if m['sections'].get(key):
            rows.append(f'#### {title}\n\n' + dice(m['sections'][key]))
    return '\n\n'.join(rows)

# ---------------------------------------------------------------- voci generiche

def entries(lines, level=12.0):
    """Divide le righe in voci a ogni titolo del livello dato; ricorda i titoli sopra."""
    out, cur, ctx = [], None, {}
    for l in lines:
        h = head(l)
        if h == 14.8:  # titolo di un blocco statistiche: fa parte della voce
            h = 0
        if h > level:
            ctx[h] = text(l)
            for k in list(ctx):
                if k < h:
                    del ctx[k]
            if cur:
                out.append(cur)
                cur = None
            continue
        if h == level:
            if cur:
                out.append(cur)
            cur = {'name': text(l), 'lines': [], 'ctx': dict(ctx), 'p': l['p']}
            continue
        if cur:
            cur['lines'].append(l)
    if cur:
        out.append(cur)
    # un titolo spezzato su due righe arriva come due titoli consecutivi senza corpo
    merged = []
    for e in out:
        if merged and not merged[-1]['lines'] and merged[-1]['p'] == e['p']:
            merged[-1]['name'] += ' ' + e['name']
            merged[-1]['lines'] = e['lines']
        else:
            merged.append(e)
    return merged

# ---------------------------------------------------------------- incantesimi

SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation']


# tabelle che il PDF impagina in modo che l'estrazione non le ricostruisce
SPELL_FIXES = {
    'teleport': [(
        """| Similar | Off | On |
|---|---|---|
| Familiarity Mishap Area Target | Target |  |
| Permanent circle — — | — | 01–00 |
| Linked object — — | — | 01–00 |
| Very familiar 01–05 06–13 | 14–24 25–00 |  |
| Seen casually 01–33 34–43 | 44–53 54–00 |  |
| Viewed once or 01–43 44–53 described | 54–73 74–00 |  |
| False destination 01–50 51–00 | — | — |""",
        """| Familiarity | Mishap | Similar Area | Off Target | On Target |
|---|---|---|---|---|
| Permanent circle | — | — | — | 01–00 |
| Linked object | — | — | — | 01–00 |
| Very familiar | 01–05 | 06–13 | 14–24 | 25–00 |
| Seen casually | 01–33 | 34–43 | 44–53 | 54–00 |
| Viewed once or described | 01–43 | 44–53 | 54–73 | 74–00 |
| False destination | 01–50 | 51–00 | — | — |""")],
}


def spell_entry(e):
    lines = e['lines']
    i, head_txt = 0, ''
    while i < len(lines) and font(lines[i]).startswith('Cambria-Italic'):
        head_txt += ' ' + text(lines[i])
        i += 1
    head_txt = head_txt.strip()
    props, last = {}, None
    labels = ('Casting Time', 'Range', 'Components', 'Component', 'Duration')
    # di solito in GillSans 9,5; qualche voce (Chill Touch) in Cambria, con l'etichetta in grassetto
    while i < len(lines) and (font(lines[i]).startswith('GillSans') and lines[i]['spans'][0]['s'] == 9.5
                              or 'Bold' in lines[i]['spans'][0]['f'] and lines[i]['spans'][0]['t'].strip().rstrip(':') in labels):
        l = lines[i]
        lab = l['spans'][0]['t'].strip().rstrip(':')
        if 'Bold' in l['spans'][0]['f'] and lab in labels:
            lab = 'Components' if lab == 'Component' else lab
            props[lab] = text(l)[len(l['spans'][0]['t'].strip()):].strip().lstrip(':').strip()
            last = lab
        elif last:
            props[last] += ' ' + text(l)
        i += 1
    m = re.match(r'Level (\d) (\w+) \((.*)\)', head_txt)
    if m:
        level, school, classes = int(m.group(1)), m.group(2), m.group(3)
    else:
        m = re.match(r'(\w+) Cantrip \((.*)\)', head_txt)
        if not m:
            raise ValueError(f'{e["name"]}: livello e scuola non trovati: {head_txt!r}')
        level, school, classes = 0, m.group(1), m.group(2)
    body = to_md(lines[i:])
    t = props.get('Casting Time', '')
    ritual = 'Ritual' in t
    conc = props.get('Duration', '').startswith('Concentration')
    comp = props.get('Components', '')
    first_dice = DICE.search(body.split('\n\n')[0])
    lvl = 'Cantrip' if level == 0 else f'Level {level}'
    md = f'*{head_txt}*\n\n' + '\n\n'.join(f'**{k}:** {props[k]}' for k in ('Casting Time', 'Range', 'Components', 'Duration') if k in props) + '\n\n' + dice(body)
    for bad, good in SPELL_FIXES.get(slug(e['name']), []):
        if bad not in md:
            raise ValueError(f'{e["name"]}: correzione non applicabile: {bad[:40]!r}')
        md = md.replace(bad, good)
    return {
        'id': slug(e['name']), 'name': e['name'],
        'summary': f'{lvl} {school} · {classes}',
        'tags': ['level-' + str(level), school.lower()] + [slug(c) for c in classes.split(', ')],
        'data': {'level': level, 'name': e['name'], 'time': re.sub(r'\s*or Ritual', '', t),
                 'range': props.get('Range', ''), 'conc': conc, 'ritual': ritual,
                 'mat': bool(re.search(r'\bM\b', comp)),
                 'notes': norm(first_dice.group(0)) if first_dice else ''},
        'text': md,
    }

# ---------------------------------------------------------------- oggetti magici, talenti, regole

def subtitle(lines):
    """Le prime righe in corsivo di una voce (tipo e rarità, categoria del talento…)."""
    i, sub = 0, ''
    while i < len(lines) and font(lines[i]).endswith('Italic') and 'Bold' not in font(lines[i]) and not lines[i]['spans'][0]['t'].startswith('\t'):
        sub += ' ' + text(lines[i])
        i += 1
        if sub.rstrip().endswith(')') or i > 2:
            break
    return sub.strip(), lines[i:]


RARITIES = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies']


def item_entry(e):
    sub, body = subtitle(e['lines'])
    md = to_md(body)
    # Sending Stones: nel PDF il sottotitolo continua sulla riga del testo
    m = re.match(r'(Wondrous Item, Uncommon) (Sending Stones .*)$', sub)
    if m:
        sub, md = m.group(1), m.group(2) + ' ' + md
    m = re.match(r'\*(\(Requires Attunement[^)]*\))\* ', md)  # Wand of the War Mage: sintonia finita nel testo
    if m:
        sub, md = sub + ' ' + m.group(1), md[m.end():]
    rar = next((r for r in reversed(RARITIES) if r.lower() in sub.lower()), '')
    kind = sub.split(',')[0].split('(')[0].strip()
    tags = [slug(kind)] + ([slug(rar)] if rar else []) + (['attunement'] if 'Attunement' in sub else [])
    return {
        'id': slug(e['name']), 'name': e['name'], 'summary': sub,
        'tags': tags, 'data': {'name': e['name'], 'qty': 1, 'notes': sub},
        'text': (f'*{sub}*\n\n' if sub else '') + dice(md),
    }


def charge_table(t):
    """Le tabelle delle cariche di bastoni e bacchette escono in molte forme spezzate
    (intestazione su due righe, due colonne di incantesimi affiancate, una sola
    colonna "Nome N"): le rifaccio come | Spell | Charge Cost |."""
    rows = [[c.strip() for c in r.strip().strip('|').split('|')] for r in t.strip().split('\n') if not r.startswith('|---')]
    head = {'Spell', 'Charge', 'Cost', 'Spell Cost', 'Charge Cost', 'Spell Cost Spell', ''}
    flat = ' '.join(c for r in rows for c in r if c not in head)
    flat = flat.replace('1 charge per spell level (maximum 4 for a level 4 spell)', '§')
    pairs = re.findall(r' ?(.+?) (\d+|§)(?= [A-Z“]|$)', flat)
    if ' '.join(f'{a} {b}' for a, b in pairs) != flat:
        raise ValueError('tabella delle cariche non riconosciuta: ' + flat)
    if any(r[0] == 'Spell Cost Spell' for r in rows):  # due colonne affiancate: torna all'ordine alfabetico
        pairs.sort()
    body = ''.join(f'| {a} | {b} |\n'.replace('§', '1 charge per spell level (maximum 4 for a level 4 spell)') for a, b in pairs)
    return '| Spell | Charge Cost |\n|---|---|\n' + body.rstrip('\n')


def fix_items(items):
    by = {i['id']: i for i in items}
    for i in items:
        i['text'] = re.sub(r'(?m)^\| (?:Spell \| Charge|Charge \| Charge|Charge|Spell \| Charge Cost) \|\n(?:\|.*\|(?:\n|$))+',
                           lambda m: charge_table(m.group(0)) + ('\n' if m.group(0).endswith('\n') else ''), i['text'])
    # Carpet of Flying e Manual of Golems: due celle fuse in una
    c = by['carpet-of-flying']
    c['text'], n = re.subn(r'(?m)^\| (\d\d–\d\d) (.+?) \|  \| ', r'| \1 | \2 | ', c['text'])
    g = by['manual-of-golems']
    g['text'], n2 = re.subn(r'(?m)\| (\d+ days) ([\d,]+ GP) \|  \|$', r'| \1 | \2 |', g['text'])
    if n != 4 or n2 != 4:
        raise ValueError('oggetti: tabelle del tappeto o del manuale non trovate')
    # Mysterious Deck: intestazione su quattro righe e ultime due colonne fuse
    md = by['mysterious-deck']
    t = re.search(r'\| \[\[1d100\]\] \| \[\[1d100\]\] \|\n\|---\|---\|\n((?:\|.*\|\n?)+)', md['text'])
    rows = re.findall(r'(?m)^\| (—|\d\d–\d\d) \| (\d\d–\d\d) (\w+) \|$', t.group(1)) if t else []
    if len(rows) != 22:
        raise ValueError('oggetti: tabella del Mysterious Deck non riconosciuta')
    md['text'] = md['text'][:t.start()] + '| [[1d100]] (13-Card Deck) | [[1d100]] (22-Card Deck) | Card |\n|---|---|---|\n' + '\n'.join(
        f'| {a} | {b} | {c} |' for a, b, c in rows) + '\n' + md['text'][t.end():]
    # Apparatus of the Crab: la colonna Down finisce in fondo ad Armor of Resistance
    ar, ap = by['armor-of-resistance'], by['apparatus-of-the-crab']
    m = re.search(r'\n\| Down \|  \|  \|  \|\n((?:\|.*\|  \|  \|  \|\n?)+)$', ar['text'])
    if not m:
        raise ValueError('oggetti: colonna Down dell\'Apparatus non trovata')
    ar['text'] = ar['text'][:m.start()]
    down = [r.strip('|').split('|')[0].strip() for r in m.group(1).strip().split('\n')]
    t = re.search(r'\| Lever \| Up \|\n\|---\|---\|\n((?:\|.*\|\n?)+)', ap['text'])
    ups = t.group(1).strip().split('\n')
    if len(ups) != len(down):
        raise ValueError('oggetti: righe dell\'Apparatus diverse')
    ap['text'] = ap['text'][:t.start()] + '| Lever | Up | Down |\n|---|---|---|\n' + '\n'.join(
        u + f' {d} |' for u, d in zip(ups, down)) + ap['text'][t.end() - (1 if t.group(0).endswith('\n') else 0):]
    # Quarterstaff of the Acrobat: titolo di paragrafo spezzato su due righe
    q = by['quarterstaff-of-the-acrobat']
    q['text'], n = re.subn(r'\*\*Acrobatic Assist \(Quarterstaff and 10-Foot Pole\*\*\n\n\*\*Forms Only\)\.\*\*',
                           '**Acrobatic Assist (Quarterstaff and 10-Foot Pole Forms Only).**', q['text'])
    # Ring of Shooting Stars: intestazione su due righe
    s = by['ring-of-shooting-stars']
    s['text'], n2 = re.subn(r'\| Number of \| Lightning \| Number of \| Lightning \|\n\|---\|---\|---\|---\|\n\| Spheres \| Damage \| Spheres \| Damage \|',
                            '| Number of Spheres | Lightning Damage | Number of Spheres | Lightning Damage |\n|---|---|---|---|', s['text'])
    # Robe of Useful Items: ultimo punto dell'elenco fuso con il paragrafo seguente
    r = by['robe-of-useful-items']
    r['text'], n3 = re.subn(r'\n- Sack In addition,', '\n- Sack\n\nIn addition,', r['text'])
    if n != 1 or n2 != 1 or n3 != 1:
        raise ValueError('oggetti: bastone dell\'acrobata, anello delle stelle cadenti o veste degli oggetti utili non riconosciuti')
    return items


def feat_entry(e):
    sub, body = subtitle(e['lines'])
    cat = e['ctx'].get(14.0, '')
    return {
        'id': slug(e['name']), 'name': e['name'], 'summary': sub or cat,
        'tags': [slug(cat.replace(' Feats', ''))] if cat else [],
        'text': (f'*{sub}*\n\n' if sub else '') + dice(to_md(body)),
    }


def rule_entry(e):
    name = e['name']
    tag = ''
    m = re.match(r'(.*?)\s*\[(.*)\]$', name)
    if m:
        name, tag = m.group(1), m.group(2)
    return {
        'id': slug(name), 'name': name, 'summary': tag or 'Rule',
        'tags': [slug(tag)] if tag else [],
        'text': dice(to_md(e['lines'])),
    }

# ---------------------------------------------------------------- equipaggiamento (tabelle a tutta pagina)

def wide_rows(lines, p0, p1, first, last_hdr):
    """Righe di una tabella larga quanto la pagina, dall'intestazione che inizia con `first`."""
    rows = {}
    for l in lines:
        if not (p0 <= l['p'] <= p1) or not is_table(l):
            continue
        key = (l['p'], round(l['b']))
        for sp in l['spans']:
            t = sp['t'].replace('\t', ' ').replace('\xa0', ' ')
            if not t.strip():
                continue
            cells = rows.setdefault(key, [])
            if cells and sp['x0'] - cells[-1]['x1'] < 6:
                cells[-1]['t'] += t
                cells[-1]['x1'] = sp['x1']
            else:
                cells.append({'x': sp['x0'], 'x1': sp['x1'], 't': t})
    out, on = [], False
    for key in sorted(rows):
        cells = sorted(rows[key], key=lambda c: c['x'])
        for c in cells:
            c['t'] = re.sub(r' +', ' ', c['t']).strip()
        names = [c['t'] for c in cells]
        if names and names[0] == first and last_hdr in names:
            hdr = [c['x'] for c in cells]
            on = True
            continue
        if on:
            row = [''] * len(hdr)
            for c in cells:
                i = max(k for k in range(len(hdr)) if c['x'] >= hdr[k] - 8) if c['x'] >= hdr[0] - 8 else 0
                row[i] = (row[i] + ' ' + c['t']).strip()
            # peso e costo a volte arrivano nella stessa cella
            if len(row) >= 2 and not row[-1] and re.match(r'.* lb\. \S', row[-2]):
                row[-2], row[-1] = re.match(r'(.* lb\.) (.*)', row[-2]).groups()
            out.append(row)
    return out


def weapons(lines):
    out, cat = [], ''
    for r in wide_rows(lines, 90, 91, 'Name', 'Cost'):
        name, dmg, props, mastery, weight, cost = r
        if name and not dmg and not cost:
            cat = name
            continue
        if not name and props and out:  # proprietà andate a capo
            out[-1]['props'] = (out[-1]['props'] + ' ' + props).strip()
            continue
        if not name or not dmg:
            continue
        out.append({'name': name, 'dmg': dmg, 'props': props, 'mastery': mastery, 'weight': weight, 'cost': cost, 'cat': cat})
    res = []
    for w in out:
        props = w['props'].rstrip(',').strip()
        props = '' if props == '—' else props
        dm = re.match(r'(\d+(?:d\d+)?) (\w+)', w['dmg'])
        text = (f'*{w["cat"]}*\n\n| Damage | Properties | Mastery | Weight | Cost |\n|---|---|---|---|---|\n'
                f'| {dice(w["dmg"])} | {props} | {w["mastery"]} | {w["weight"]} | {w["cost"]} |')
        res.append({
            'id': slug(w['name']), 'name': w['name'], 'summary': f'{w["cat"][:-1] if w["cat"].endswith("s") else w["cat"]} · {w["dmg"]}',
            'tags': ['weapon', slug(w['cat'])],
            'data': {'name': w['name'], 'atk': '', 'dmg': dm.group(1) if dm else '', 'type': dm.group(2) if dm else '',
                     'notes': ', '.join(x for x in (props, f'Mastery: {w["mastery"]}' if w['mastery'] else '') if x)},
            'text': text,
        })
    return res


def armor(lines):
    out, cat = [], ''
    for r in wide_rows(lines, 92, 92, 'Armor', 'Cost'):
        name, ac, stren, stealth, weight, cost = r
        if name and not ac:
            cat = name
            continue
        if not name:
            continue
        out.append({
            'id': slug(name), 'name': name, 'summary': f'{cat.split(" (")[0]} · AC {ac}',
            'tags': ['armor', slug(cat.split(' (')[0])],
            'data': {'name': name, 'qty': 1, 'notes': f'AC {ac}' + (f', {stealth} on Stealth' if stealth not in ('—', '') else '')},
            'text': f'*{cat}*\n\n| Armor Class (AC) | Strength | Stealth | Weight | Cost |\n|---|---|---|---|---|\n| {ac} | {stren} | {stealth} | {weight} | {cost} |',
        })
    return out


def gear_entry(e):
    m = re.match(r'(.*?) \(([^)]*)\)$', e['name'])
    name, cost = (m.group(1), m.group(2)) if m else (e['name'], '')
    kind = e['ctx'].get(14.0) or e['ctx'].get(18.0, '')
    md = to_md(e['lines'])
    return {
        'id': slug(name), 'name': name, 'summary': f'{kind} · {cost}' if cost else kind,
        'tags': ['tool' if e['ctx'].get(18.0) == 'Tools' else 'gear'],
        'data': {'name': name, 'qty': 1, 'notes': ''}, 'list': 'equipment',
        'text': (f'**Cost:** {cost}\n\n' if cost else '') + dice(md),
    }


# refusi del PDF nel testo degli oggetti
GEAR_TYPOS = [('10-footsquare', '10-foot-square'), ('15- foot', '15-foot'), ('11/2 pints', '1½ pints')]


def fix_gear(gear):
    """La tabella Adventuring Gear (peso e costo di ogni oggetto) è a tutta pagina e
    l'estrazione la attacca alla voce Ammunition: la tolgo da lì e metto il peso in
    ogni voce. Negli strumenti, Utilize e Craft (o Variants) finiscono in una sola
    cella: diventano righe proprie, come Ability e Weight."""
    by = {g['id']: g for g in gear}
    am = by['ammunition']
    m = re.search(r'\n\n#### Adventuring Gear\n\n\| Item \| Weight \| Cost \|\n\|---\|---\|---\|\n((?:\|.*\|\n?)+)', am['text'])
    if not m:
        raise ValueError('equipaggiamento: tabella Adventuring Gear non trovata')
    am['text'] = am['text'][:m.start()] + am['text'][m.end() - (1 if m.group(0).endswith('\n') else 0):]
    weight = {}
    for row in m.group(1).strip().split('\n'):
        cells = [c.strip() for c in row.strip('|').split('|')]
        mm = re.match(r'(.*?) (1,000 GP)$', cells[1])  # Spyglass: peso e costo nella stessa cella
        if mm:
            cells[1:3] = [mm.group(1), mm.group(2)]
        weight[re.sub(r' \(.*\)$', '', cells[0])] = cells[1]
    for g in gear:
        for a, b in GEAR_TYPOS:
            g['text'] = g['text'].replace(a, b)
        if 'gear' in g['tags']:
            w = weight.pop(g['name'], None)
            if w is None:
                raise ValueError(f'equipaggiamento: peso di {g["name"]} non trovato')
            g['text'] = g['text'].replace('\n\n', f'\n\n**Weight:** {w}\n\n', 1)
        else:
            t = re.search(r'\| Ability: (.*?) \| Weight: (.*?) \|\n\|---\|---\|\n\| (.*?) \|  \|$', g['text'])
            if not t:
                raise ValueError(f'equipaggiamento: tabella dello strumento {g["id"]} non riconosciuta')
            rest = re.sub(r' (Craft|Variants): ', r'\n\n**\1:** ', t.group(3))
            rest = re.sub(r'^Utilize: ', '**Utilize:** ', rest)
            g['text'] = g['text'][:t.start()] + f'**Ability:** {t.group(1)}\n\n**Weight:** {t.group(2)}\n\n{rest}'
    left = set(weight) - {'Spell Scroll'}
    if left:
        raise ValueError(f'equipaggiamento: pesi senza voce: {sorted(left)}')
    return gear


def origin_entry(e, kind):
    md = re.sub(r'(?<=\S)  +(?=\S)', ' ', dice(to_md(e['lines'])).replace('\u200b', ''))
    # "**Speed:** 30 feet As a Dwarf, ...": la velocità e la frase che segue sono sulla stessa riga
    md = re.sub(r'(\*\*Speed:\*\* \d+ feet) (As an? )', r'\1\n\n\2', md)
    return {
        'id': slug(e['name']), 'name': e['name'], 'summary': kind, 'tags': [slug(kind)],
        'text': md,
    }


def cut(md, pat, id, rep=''):
    m = re.search(pat, md)
    if not m:
        raise ValueError(f'origini: {id}: testo da spostare non trovato')
    return md[:m.start()] + rep + md[m.end():], m


def table_rows(t):
    return [[c.strip() for c in r.strip().strip('|').split('|')] for r in t.strip().split('\n')[2:]]


def fix_origins(origins):
    """Nel PDF le tabelle delle specie sono ai margini delle pagine e l'estrazione le
    mette nella voce sbagliata o le spezza in due: le colonne Level 3 e Level 5 dei
    lignaggi elfici finiscono in mezzo allo Gnomo, la tabella delle eredità immonde
    sotto l'Umano e le sue colonne Level 3 e Level 5 in fondo al Tiefling."""
    by = {o['id']: o for o in origins}
    gnome, elf, human, tief = by['gnome'], by['elf'], by['human'], by['tiefling']
    lvl = r'\n\n(\| Level 3 \| Level 5 \|\n\|---\|---\|\n(?:\|.*\|\n?)+)'
    gnome['text'], m = cut(gnome['text'], lvl + r'\n', 'gnome', ' ')  # la tabella spezza una frase
    elf35 = table_rows(m.group(1))
    tief['text'], m = cut(tief['text'], lvl + r'$', 'tiefling')
    tief35 = table_rows(m.group(1))
    human['text'], m = cut(human['text'], r'\n\n(#### Fiendish Legacies\n\n\| Legacy \| Level 1 \|\n\|---\|---\|\n(?:\|.*\|\n?)+)$', 'human')
    legacy = m.group(1)

    def widen(table, rows35):
        head, sep, *rows = table.strip().split('\n')
        if len(rows) != len(rows35):
            raise ValueError('origini: righe delle tabelle diverse')
        out = [head + ' Level 3 | Level 5 |', sep + '---|---|']
        out += [r + f' {a} | {b} |' for r, (a, b) in zip(rows, rows35)]
        return '\n'.join(out)
    t = re.search(r'\| Lineage \| Level 1 \|\n(?:\|.*\|\n?)+', elf['text'])
    if not t:
        raise ValueError('origini: tabella dei lignaggi elfici non trovata')
    elf['text'] = elf['text'].replace(t.group(0).rstrip('\n'), widen(t.group(0), elf35))
    title, table = legacy.split('\n\n', 1)
    anchor = 'of the appropriate level.\n\n'
    if anchor not in tief['text']:
        raise ValueError('origini: tiefling senza punto di inserimento')
    tief['text'] = tief['text'].replace(anchor, anchor + title + '\n\n' + widen(table, tief35) + '\n\n', 1)
    return origins

# ---------------------------------------------------------------- classi

CORE_LABELS = ['Primary Ability', 'Hit Point Die', 'Saving Throw Proficiencies', 'Skill Proficiencies',
               'Weapon Proficiencies', 'Tool Proficiencies', 'Armor Training', 'Starting Equipment']


def level_table(lines, title_line):
    """La tabella "<Classe> Features", larga quanto la pagina: righe dei livelli 1-20."""
    pg, y0 = title_line['p'], title_line['b']
    spans = []
    for l in lines:
        if l['p'] != pg or l['b'] <= y0 or not is_table(l):
            continue
        for sp in l['spans']:
            if sp['t'].strip():
                spans.append({'x': sp['x0'], 'x1': sp['x1'], 'y': round(sp['y']), 't': re.sub(r'\s+', ' ', sp['t'].replace('\xa0', ' ')).strip(),
                              'f': sp['f'], 'line': l})
    rows = {}
    for sp in spans:
        rows.setdefault(sp['y'], []).append(sp)
    ys = sorted(rows)
    first = next(y for y in ys if min(rows[y], key=lambda c: c['x'])['t'] == '1')
    ref = sorted(rows[first], key=lambda c: c['x'])
    cols = [c['x'] for c in ref]
    mids = [(c['x'] + c['x1']) / 2 for c in ref]
    feat = 2  # Livello, Bonus di competenza, Privilegi: i privilegi sono allineati a sinistra

    def col(c):
        if abs(c['x'] - cols[feat]) < 4:
            return feat
        m = (c['x'] + c['x1']) / 2
        return min((i for i in range(len(cols)) if i != feat), key=lambda i: abs(mids[i] - m))
    head = [[] for _ in cols]
    super_ = ''
    for y in ys:
        if y >= first:
            break
        for c in sorted(rows[y], key=lambda c: c['x']):
            if c['t'].startswith('—'):
                super_ = c['t'].strip('—').strip()
            else:
                head[col(c)].append(c['t'])
    body, used = [], set()
    for y in ys:
        if y < first:
            for c in rows[y]:
                used.add(id(c['line']))
            continue
        cells = [''] * len(cols)
        for c in sorted(rows[y], key=lambda c: c['x']):
            i = col(c)
            cells[i] = (cells[i] + ' ' + c['t']).strip()
        if cells[0]:
            if not cells[0].isdigit():
                break
            body.append(cells)
        elif body:  # testo andato a capo nella colonna dei privilegi
            for i, c in enumerate(cells):
                if c:
                    body[-1][i] = (body[-1][i] + ' ' + c).strip()
        else:
            break
        for c in rows[y]:
            used.add(id(c['line']))
        if cells[0] == '20':
            # eventuale riga a capo dopo il 20
            continue
    names = [' '.join(h) for h in head]
    if super_:
        # le colonne degli slot hanno per titolo solo il livello: 1, 2, 3…
        names = [f'{n}°' if re.fullmatch(r'\d', n) else n for n in names]
    md = '| ' + ' | '.join(names) + ' |\n|' + '---|' * len(names) + '\n'
    md += ''.join('| ' + ' | '.join(r) + ' |\n' for r in body)
    return md, body, names, used


def split_heads(lines, level):
    """Divide in sezioni a ogni titolo della dimensione data (titoli su due righe uniti)."""
    out, cur = [], {'name': '', 'lines': []}
    for l in lines:
        if head(l) == level:
            if cur['lines'] or cur['name'] == '':
                out.append(cur)
                cur = {'name': text(l), 'lines': [], 'p': l['p']}
            else:
                cur['name'] += ' ' + text(l)
            continue
        cur['lines'].append(l)
    out.append(cur)
    return [c for c in out if c['name'] or c['lines']]


FEAT_RE = re.compile(r'^Level (\d+): (.+)$')


def feature_items(md_sections):
    """Le voci "Level N: Nome" → elementi per la scheda: livello, nome e la prima frase."""
    items = []
    for sec in md_sections:
        m = FEAT_RE.match(sec['name'])
        if not m:
            continue
        txt = plain(sec['md'])
        first = re.split(r'(?<=[.!?])\s', txt, maxsplit=1)[0] if txt else ''
        if re.search(r'(following|below)[^.]*[.:]$', first):
            # "ottieni i benefici seguenti": meglio i loro nomi
            names = re.findall(r'^\*\*([^*]+?)\.?\*\*', sec['md'], flags=re.M)
            if names:
                first = first.rstrip('.:') + ': ' + ', '.join(names) + '.'
        if len(first) > 220:
            first = first[:217].rsplit(' ', 1)[0] + '…'
        items.append({'level': int(m.group(1)), 'name': m.group(2), 'text': first})
    return items


def class_sections(lines):
    secs = []
    for sec in split_heads(lines, 12.0):
        md = dice(to_md(sec['lines']))
        # motto della sottoclasse o prerequisito in corsivo a inizio paragrafo: riga a sé
        md = re.sub(r'^(\*[^*]+\*) (?=\S)', r'\1\n\n', md)
        secs.append({'name': sec['name'], 'md': md})
    return secs


def sections_md(secs):
    out = []
    for s in secs:
        if s['name']:
            out.append('### ' + s['name'])
        if s['md']:
            out.append(s['md'])
    return '\n\n'.join(out)


def classes(lines):
    out = []
    for cls in split_heads(lines, 18.0):
        name = cls['name']
        if not name or name == 'Classes':
            continue
        cid = slug(name)
        parts = split_heads(cls['lines'], 14.0)
        intro = parts[0] if not parts[0]['name'] else {'lines': []}
        # tabella dei livelli: titolo da 10,5 "<Classe> Features"
        tl = next(l for l in cls['lines'] if head(l) == 10.5 and text(l) == f'{name} Features')
        table, rows, cols, used = level_table(cls['lines'], tl)
        skip = lambda l: id(l) in used or l is tl
        core_md = dice(to_md([l for l in intro['lines'] if not skip(l)]))
        # "Weapon Proficiencies Simple…" arriva in una cella sola
        for lab in CORE_LABELS:
            core_md = re.sub(rf'^\| {lab} ([^|]+?) \|  \|$', rf'| {lab} | \1 |', core_md, flags=re.M)
        m = re.search(r'Hit Point Die \| D(\d+)', core_md)
        hit_die = f'd{m.group(1)}' if m else ''
        m = re.search(r'Primary Ability \| ([^|]+?) \|', core_md)
        primary = m.group(1).strip() if m else ''
        body, subs, opts = [], [], []
        for part in parts:
            pname = part['name']
            ls = [l for l in part['lines'] if not skip(l)]
            if not pname:
                continue
            if pname.endswith('Spell List'):
                # niente copia dell'elenco: un collegamento agli incantesimi con l'etichetta della classe
                body.append(f'### {pname}\n\n[[#spells/{cid}|{name} spells]]')
                continue
            if 'Subclass:' in pname:
                sname = pname.split(':', 1)[1].strip()
                secs = class_sections(ls)
                desc = secs[0]['md'] if secs and not secs[0]['name'] else ''
                sub_tag = secs[0]['md'].split('\n')[0] if desc else ''
                subs.append({
                    'id': slug(sname), 'name': sname, 'summary': f'{name} Subclass', 'tags': ['subclass', cid],
                    'apply': {'set': {'subclass': sname}, 'append': 'classFeatures', 'items': feature_items(secs)},
                    'text': f'*{name} Subclass*\n\n' + sections_md(secs),
                })
                continue
            if pname.endswith('Options'):
                kind = pname[:-len(' Options')]
                secs = class_sections(ls)
                lead = secs[0]['md'] if secs and not secs[0]['name'] else ''
                for sec in secs:
                    if not sec['name']:
                        continue
                    sub, txt = '', sec['md']
                    mm = re.match(r'\*Prerequisite: ([^*]+)\*\n\n', txt)
                    if mm:
                        sub, txt = mm.group(1), txt[mm.end():]
                    opts.append({
                        'id': slug(sec['name']), 'name': sec['name'],
                        'summary': f'{kind} Option' + (f' · {sub}' if sub else ''), 'tags': ['option', slug(kind), cid],
                        'text': f'*{kind} Option*' + (f'\n\n*Prerequisite: {sub}*' if sub else '') + '\n\n' + txt,
                    })
                body.append(f'### {pname}\n\n' + (lead + '\n\n' if lead else '') +
                            ', '.join(f'[[@classes/{slug(s["name"])}|{s["name"]}]]' for s in class_sections(ls) if s['name']))
                continue
            secs = class_sections(ls)
            if pname.endswith('Class Features'):
                feats = feature_items(secs)
                body.append(f'### {pname}\n\n' + (secs[0]['md'] if secs and not secs[0]['name'] else ''))
                body.append(f'#### {name} Features\n\n' + table)
                body.append(sections_md([s for s in secs if s['name']]).replace('\n### ', '\n#### ').replace('### ', '#### ', 1))
            else:
                body.append(f'### {pname}\n\n' + sections_md(secs).replace('### ', '#### '))
        body.append('### Subclasses\n\n' + ', '.join(f'[[@classes/{s["id"]}|{s["name"]}]]' for s in subs))
        out.append({
            'id': cid, 'name': name, 'summary': f'Class · {hit_die} · {primary}', 'tags': ['class', cid],
            'apply': {'set': {'class': name, 'hitDie': hit_die}, 'append': 'classFeatures', 'items': feats},
            'text': core_md + '\n\n' + '\n\n'.join(b for b in body if b.strip()),
        })
        out += subs + opts
    return out

# ---------------------------------------------------------------- collegamenti fra voci


def link(colls):
    """*Fireball* → [[@spells/fireball|Fireball]] quando il nome in corsivo è una voce."""
    names = {}
    for cid in ('spells', 'items'):
        for e in colls[cid]['entries']:
            names[e['name'].lower()] = f'@{cid}/{e["id"]}'
    def rep(m, self_id):
        target = names.get(m.group(1).lower())
        if not target or target.endswith('/' + self_id):
            return m.group(0)
        return f'[[{target}|{m.group(1)}]]'
    for c in colls.values():
        for e in c['entries']:
            e['text'] = re.sub(r'(?<!\*)\*([^*\[\]]+?)\*(?!\*)', lambda m: rep(m, e['id']), e['text'])

# ---------------------------------------------------------------- traduzioni

IT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'srd52-it')


IT_FEAT_RE = re.compile(r'^#{3,4} Livello (\d+): (.+)$', re.M)


def text_items(text, en_items, eid):
    """I privilegi per la scheda dal testo tradotto: le sezioni "Livello N: Nome", come feature_items."""
    heads = list(IT_FEAT_RE.finditer(text))
    items = []
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        md = re.split(r'^#{1,4} ', text[m.end():end], maxsplit=1, flags=re.M)[0].strip()
        txt = plain(md)
        first = re.split(r'(?<=[.!?])\s', txt, maxsplit=1)[0] if txt else ''
        if re.search(r'(seguent[ei]|sotto)[^.]*[.:]$', first):
            names = re.findall(r'^\*\*([^*]+?)\.?\*\*', md, flags=re.M)
            if names:
                first = first.rstrip('.:') + ': ' + ', '.join(names) + '.'
        if len(first) > 220:
            first = first[:217].rsplit(' ', 1)[0] + '…'
        items.append({'level': int(m.group(1)), 'name': m.group(2), 'text': first})
    if [i['level'] for i in items] != [i['level'] for i in en_items]:
        sys.exit(f'{eid}: i privilegi tradotti non corrispondono: {[i["level"] for i in items]}')
    return items


def translate(cid, entries):
    """Unisce la traduzione italiana (tools/srd52-it/<raccolta>.json): ogni testo diventa {en, it}.

    Una voce tradotta può avere name, summary, text, data (valori per chiave) e items
    (i privilegi di apply, nello stesso ordine: name e text). Quello che manca resta in inglese.
    """
    path = os.path.join(IT_DIR, cid + '.json')
    tr = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    unknown = set(tr) - {e['id'] for e in entries}
    if unknown:
        sys.exit(f'{path}: voci che non esistono: {sorted(unknown)[:10]}')
    for e in entries:
        t = tr.get(e['id'], {})
        en_name = e['name']
        both = lambda en, it: {'en': en, 'it': it} if it else {'en': en}
        e['name'] = both(en_name, t.get('name'))
        if e.get('summary'):
            e['summary'] = both(e['summary'], t.get('summary'))
        if e.get('text'):
            e['text'] = both(e['text'], t.get('text'))
        for k, v in list(e.get('data', {}).items()):
            it = t.get('data', {}).get(k) or (t.get('name') if v == en_name else None)
            if it:
                e['data'][k] = {'en': v, 'it': it}
        a = e.get('apply')
        if a:
            for k, v in list(a.get('set', {}).items()):
                if v == en_name and t.get('name'):
                    a['set'][k] = {'en': v, 'it': t['name']}
            if a.get('items') and t.get('text') and 'items' not in t:
                t['items'] = text_items(t['text'], a['items'], e['id'])
            for item, ti in zip(a.get('items', []), t.get('items', [])):
                item['name'] = both(item['name'], ti.get('name'))
                if item.get('text'):
                    item['text'] = both(item['text'], ti.get('text'))

# ---------------------------------------------------------------- tutto insieme


def unique(entries):
    seen = {}
    for e in entries:
        base, n = e['id'], 2
        while e['id'] in seen:
            e['id'] = f'{base}-{n}'
            n += 1
        seen[e['id']] = True
    return entries


def main(pdf, out):
    L = load_lines(pdf)
    mons = [monster_entry(m) for m in monsters(pages(L, 258, 364), lambda l: '')]
    spells = [spell_entry(e) for e in entries(pages(L, 107, 175))]
    items = fix_items([item_entry(e) for e in entries(pages(L, 209, 253))])
    equip = weapons(L) + armor(L) + fix_gear([gear_entry(e) for e in entries(pages(L, 93, 100)) if e['ctx'].get(18.0) in ('Adventuring Gear', 'Tools')])
    for e in weapons_ids(equip):
        e['list'] = 'weapons'
    feats = [feat_entry(e) for e in entries(pages(L, 87, 88))]
    rules = [rule_entry(e) for e in entries(pages(L, 176, 191))]
    clss = classes(pages(L, 28, 82))
    origins = fix_origins([origin_entry(e, 'Background' if e['ctx'].get(14.0) == 'Background Descriptions' else 'Species')
               for e in entries(pages(L, 83, 86)) if e['ctx'].get(14.0) in ('Background Descriptions', 'Species Descriptions')])
    colls = {
        'monsters': {'label': 'comp.monsters', 'sheet': 'monster', 'entries': mons},
        'spells': {'label': 'comp.spells', 'sheet': 'character', 'list': 'spells', 'entries': spells},
        'items': {'label': 'comp.items', 'sheet': 'character', 'list': 'equipment', 'entries': items},
        'equipment': {'label': 'comp.equipment', 'sheet': 'character', 'list': 'equipment', 'entries': equip},
        'classes': {'label': 'comp.classes', 'sheet': 'character', 'entries': clss},
        'feats': {'label': 'comp.feats', 'entries': feats},
        'origins': {'label': 'comp.origins', 'entries': origins},
        'rules': {'label': 'comp.rules', 'entries': rules},
    }
    for c in colls.values():
        unique(c['entries'])
        for e in c['entries']:
            e.pop('group', None)
    link(colls)
    for cid, c in colls.items():
        translate(cid, c['entries'])
    os.makedirs(out, exist_ok=True)
    for cid, c in colls.items():
        data = json.dumps(c, ensure_ascii=False, separators=(',', ':')).encode() + b'\n'
        # compresso e con data fissa: lo stesso PDF dà sempre gli stessi file
        with open(os.path.join(out, cid + '.json.gz'), 'wb') as f:
            f.write(gzip.compress(data, compresslevel=9, mtime=0))
        print(f'{cid}: {len(c["entries"])} voci')


def weapons_ids(equip):
    return [e for e in equip if 'weapon' in e['tags']]


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
