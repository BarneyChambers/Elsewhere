"""Offline, edition-locked import of facts, not glossary prose, from USDA GDS v5.

Requires Python 3.10+ and pdfplumber 0.11.9. Run with the original PDF as
argument and --check to compare against the committed edition. Only word
positions, font and text for these 208 pages are inspected in memory. Manual
transcription covers maps, diagrams, broken headings and split-column rows.
The simulator, browser, build and tests have no Python or PDF dependency.
"""

import argparse
from functools import cache
import hashlib
import json
import pathlib
import re
import unicodedata

import pdfplumber

SHA256 = "598169e83d02aea9876dbe2531cbb00e4b181802c3a7cef4fc6672a8fcaf9c8a"


@cache
def words(n):
    page = pdf.pages[n - 1]
    data = page.extract_words(
        extra_attrs=["fontname", "size"], keep_blank_chars=False, x_tolerance=1.2, y_tolerance=3
    )
    page.close()
    return [
        [
            round(w["x0"], 1),
            round(w["top"], 1),
            round(w["x1"], 1),
            w["text"],
            w["fontname"].split("+")[-1],
            round(w["size"], 1),
        ]
        for w in data
    ]


def rows(ws):
    rows = []
    for w in sorted(ws, key=lambda t: (t[1], t[0])):
        if not rows or w[1] - rows[-1][0][1] > 4.5:
            rows.append([])
        rows[-1].append(w)
    return [sorted(r) for r in rows]


def clean(x):
    return re.sub(
        r"\s+",
        " ",
        x.replace("\u00ad", "")
        .replace("–", "-")
        .replace("−", "-")
        .replace("—", "-")
        .replace("‐", "-")
        .replace("“", '"')
        .replace("”", '"'),
    ).strip()


def content(ws):
    return clean(" ".join(w[3] for w in ws))


def cols(n, cut=310, bottom=731, top=50):
    words0 = words(n)
    for column in [0, 1]:
        for r in rows([w for w in words0 if (w[0] >= cut) == column and top < w[1] < bottom]):
            yield column, r


def codes():
    data = []
    for n in [*range(26, 53), *range(173, 182), *range(183, 200)]:
        for col, r in cols(n, 310, 745):
            pos = r[0][1]
            idx = len(r)
            while (
                idx > 0
                and r[idx - 1][0] > (427 if col else 198)
                and re.fullmatch(r"[A-Z-]{1,5}", r[idx - 1][3])
            ):
                idx -= 1
            c = content(r[idx:]).replace(" ", "")
            t = content(r[:idx])
            t = re.sub(
                r"\s*\((?:also|water|i\.e|singular|anthro|seasonal|plural|tumuli).*", "", t, flags=re.I
            ).strip()
            data.append((n, col, pos, t, c, content(r)))
    return data


# The typeface and horizontal indentation distinguish headwords from bold
# cross references. Editorial exceptions below apply to this edition only.
def glossary():
    entries = []
    for n in range(89, 167):
        for col, r in cols(n, 311, 729, 55):
            t = content(r)
            if "(430-VI-" in t or t.startswith("(c) Glossary"):
                continue
            if n == 122 and t.startswith("human - transported"):
                t = t.replace("human - transported", "human-transported")
            if t.startswith("hill top ("):
                t = t.replace("s ummit", "summit")
            for fix in (
                "anthropogenic feature",
                "hill top",
                "lakebed [relict]",
                "subglacial",
                "subsoil",
                "substratum",
                "topsoil",
            ):
                if (
                    t.startswith(fix + " ")
                    and t[len(fix) + 1 :].startswith(("a)", "(", "The"))
                    and "Bold" in r[0][4]
                ):
                    t = fix + " - " + t[len(fix) + 1 :]
            start = "Bold" in r[0][4] and (r[0][0] < 59 if not col else r[0][0] < 330)
            m = re.match(r"^([^:;]{1,60}?)\s+-\s*(.*)", t)
            if (
                (start or re.match("midden -|doline karst -|Broad interstream divide -", t))
                and m
                and m[1][0].isalpha()
                and "Compare" not in m[1]
                and not t.startswith("not included ")
            ):
                entries.append([n, m[1].strip(), m[2], r[0][1], col, n])
            elif entries:
                entries[-1][2] += (" " if not entries[-1][2].endswith("-") else "") + t
                entries[-1][5] = n
    for n, t, d, y, c, end in entries:
        if t in ["diatomaceous earth", "dip", "flat", "gut", "hummock", "pothole"] and d.startswith("["):
            t += " " + d.split("]")[0] + "]"
        elif t == "dip":
            t += " [structural geology]"
        if t == "geomorphic component" and ":" in d[:37]:
            t += " - " + d.split(":")[0]
        yield n, t, d, end


def key(t):
    t = unicodedata.normalize("NFKD", t)
    return re.sub("[^a-z0-9]+", "-", t.lower().encode("ascii", "ignore").decode()).strip("-")


def title(t):
    t = clean(t).replace("[ ", "[").replace(" ]", "]").replace("moutonnee", "moutonnée").replace(" - ", "-")
    return t


sets = [
    "coastal",
    "lacustrine",
    "fluvial",
    "solution",
    "eolian",
    "glacial",
    "periglacial",
    "mass-movement",
    "volcanic",
    "structural",
    "slope",
    "erosional",
    "depressional",
    "wetlands",
    "water",
    "subaqueous",
]


# Read both the survey lists and the repeated NSSH lists. Forms can occur
# at several scales and in many settings. Keep both page and local code.
def table():
    cd = codes()
    tags = {}
    for n, col, y, t, c, row in cd:
        if not col and re.match(
            r"^(Microfeatures|Landforms|Landscapes|Anthropogenic (?:Landforms|Feature)):", row
        ):
            tags.setdefault(n, []).append((y, row.split(":")[0].lower().rstrip("s").replace(" ", "-")))
    for n, col, y, t, c, row in cd:
        if c in ["OTHER", "NP"]:
            continue
        if (n, y) in [(32, 297.9), (52, 601.8)]:
            t, c = "estuarine tidal stream", "ETS"
        if (n, y) == (35, 447.9):
            t, c = "gut [channel]", "WH"
        if (n, y) == (181, 369.7):
            t, c = "filled marshland", "FM"
        if (n, y) == (183, 583.9):
            t, c = "strait", "STT"
        if (n, y) == (184, 501.6):
            t, c = "shore complex", "SHC"
        if not c:
            continue
        if not t or (t.endswith(")") and not "(" in t):
            t = {
                "FW": "free face",
                "RIS": "rise",
                "RCT": "reclaimed mineland anthroscape",
                "RXT": "resource extraction anthroscape",
                "DC": "dredged channel",
                "BAY": "bay [coast]",
                "TK": "thermokarst depression",
                "PA": "palsa",
                "PU": "volcanic pressure ridge",
                "SOD": "semi-open depression",
                "ETS": "estuarine tidal stream",
            }[c]
        t = title(re.sub(r"\s*\(.*", "", t).strip(";"))
        if "gut" == t:
            t = "gut [valley]" if c == "GV" else "gut [channel]"
        if "relict" in row and not "relict" in t:
            t += " [relict]"
        if t == "oxbow lake" and "ephemeral" in row:
            t += " [ephemeral]"
        if n >= 173 and n <= 181:
            s = (
                "landscape"
                if n == 173
                else (
                    "landform"
                    if n <= 178
                    else (
                        "microfeature"
                        if n <= 180
                        else (
                            "anthroscape"
                            if y < 171
                            else "anthropogenic-landform" if y < 454 else "anthropogenic-microfeature"
                        )
                    )
                )
            )
            fam = None
        elif n <= 34:
            s = (
                "landscape"
                if n == 26 or (n == 27 and y < 175)
                else (
                    "landform"
                    if n <= 31
                    else (
                        "microfeature"
                        if n == 32 or (n == 33 and y < 360)
                        else (
                            "anthroscape"
                            if n == 33 and y < 525
                            else (
                                "anthropogenic-landform"
                                if n == 33 or y < 170
                                else "anthropogenic-microfeature"
                            )
                        )
                    )
                )
            )
            fam = None
        else:
            i = (
                0
                if n in [35, 36, 183] or (n == 184 and y < 170)
                else n - 36 if n <= 41 else n - 37 if n < 53 else 1 if n == 184 else n - 184
            )
            fam = sets[i]
            s = "landform" if n in [36, 42, 184] else "landscape"
            if n == 184 and y > 170:
                s = "landscape"
            for v, label in tags.get(n, []):
                if v < y and not (n == 184 and y > 170 and v < 170):
                    s = label
            if s == "anthropogenic-feature":
                s = "anthropogenic-landform"
        if s == "microfeature" and t == "bar":
            t = "bar [Microfeature]"
        if t == "pothole" and fam == "glacial":
            t += " [glacial geology]"
        if t == "cove":
            t += " [water]" if c == "COW" else " [geom.]"
        if t == "headwall":
            t += " [anthropogenic]" if s.startswith("anthro") else " [glacial]"
        if t == "cutbank" and s.startswith("anthro"):
            t += " [anthropogenic]"
        if t == "pond" and s.startswith("anthro"):
            t += " [human-made]"
        if t == "hummock" and s == "microfeature":
            t += " [patterned ground]"
        yield n, s, t, c, fam


def exhibits():
    for n in range(200, 205):
        for col, r in cols(n, 310, 745, 105 if n in [200, 203] else 48):
            t = content(r)
            if t.startswith("(430") or t.startswith("NR") or "RECOMMENDED" in t:
                continue
            m = re.match("^(.*?)(?: *- *(NP|NR))?$", t)
            yield n, title(m[1].replace(" (", " [").replace(")", "]")), m[2]


pages = [
    [1, 7, "Front matter, scope and survey conventions"],
    [8, 12, "Data elements, nesting and measurement examples"],
    [13, 23, "Physiographic location and optional levels"],
    [24, 25, "Choice-list conventions and overlapping environments"],
    [26, 34, "Six alphabetical choice lists"],
    [35, 52, "Sixteen environment and setting groups"],
    [53, 57, "Surface morphometry"],
    [58, 59, "Drainage pattern diagrams"],
    [60, 61, "References"],
    [62, 67, "Data element definitions"],
    [68, 68, "Glossary pointer"],
    [69, 70, "Excluded terms and crosswalks"],
    [71, 72, "Map key"],
    [73, 77, "National examples and Colorado Plateau inset"],
    [78, 79, "Ohio example"],
    [80, 82, "New Mexico examples and symbol key"],
    [83, 84, "Oregon local-name example"],
    [85, 88, "NSSH Part 629 front matter, scope and citation keys"],
    [89, 166, "Glossary definitions"],
    [167, 172, "Glossary references"],
    [173, 182, "Exhibit 629-1 alphabetical lists and separator"],
    [183, 199, "Exhibit 629-1 process groups including separator p.185"],
    [200, 202, "Exhibit 629-2 material and structural terms"],
    [203, 204, "Exhibit 629-3 processes and geologic time"],
    [205, 205, "Exhibit 629-4 North American glacial chronology"],
    [206, 206, "Exhibit 629-5 till by position and medium"],
    [207, 208, "Exhibit 629-6 pyroclast fractions, lithification and references"],
]
terms = {}
synonyms = {
    "accretion": "aggradation",
    "bajada": "coalescent fan piedmont",
    "barrier beach [relict]": "offshore barrier|offshore beach|bar beach",
    "block field": "felsenmeer",
    "bolson": "intermontane basin",
    "borrow pit": "barrow pit",
    "coppice mound": "coppice dune",
    "crag and tail": "lee-side cone",
    "cutter": "grike|subsurface karren",
    "escarpment": "scarp",
    "glacier outburst flood": "jokulhlaup|jökulhlaup|jokuhlaup",
    "gulch": "ravine",
    "gut [channel]": "tidal channel",
    "headwall [anthropogenic]": "highwall",
    "ice-marginal stream": "ice-marginal drainage",
    "interfurrow": "row|tillage row|tillage ridge|tillage mound",
    "interior valley": "polje",
    "karst valley": "compound sinkhole|uvala",
    "lateral spread": "spread",
    "lava dome": "resurgent dome",
    "lava flow unit": "flow unit",
    "lava trench": "lava channel",
    "outwash plain": "sandur",
    "rock varnish": "desert varnish|desert patina",
    "sinkhole": "doline",
    "sinkhole karst": "doline karst",
    "slip surface": "shear surface",
    "slope": "slope gradient|gradient",
    "solution corridor": "bogaz|zanjon",
    "solution fissure": "kluftkarren",
    "stone net": "sorted polygon|stone polygon",
    "terracettes": "catstep|sheep track|cattle track",
    "tower karst": "fenglin|fengcong|turmkarst",
    "stone line": "carpedolith",
    "washover-fan flat": "storm-surge platform flat",
    "Carolina Bay": "Grady ponds|Delmarva Bays",
    "tree-tip": "tree-throw|windthrow",
    "wash": "dry wash|arroyo",
    "window": "fenster",
    "drainage pattern": "drainage network",
    "aspect": "slope aspect",
    "palsa": "peat hummock",
    "tumulus": "tumuli",
}
variants = {
    "ash flo": "ash flow",
    "bar & channel": "bar and channel topography",
    "bar and channel": "bar and channel topography",
    "batholiths": "batholith",
    "bluf": "bluff",
    "circle": "circles",
    "cove [geom.]": "cove",
    "cove [water body]": "cove [water]",
    "earth flow": "earthflow",
    "eroded fan-remnant side slope": "eroded fan-remnant sideslope",
    "esturary": "estuary",
    "headwall [anthro]": "headwall [anthropogenic]",
    "ice-marginal steam": "ice-marginal stream",
    "interfluves": "interfluve",
    "lacolith": "laccolith",
    "levees": "levee",
    "non-sorted circle": "nonsorted circle",
    "roche moutonn é e": "roche moutonnée",
    "rouche moutonnée": "roche moutonnée",
    "stripes": "stripe",
    "submerged point bar [coastal]": "submerged point bar",
    "turf hummocks": "turf hummock",
    "toe [mass movement]": "toe",
    "andesitic lahar": "andesitic lahar deposit",
    "bombs [volcanic]": "bomb [volcanic]",
    "flowtill": "flow till",
    "glaciofluvial deposits": "glaciofluvial deposit",
    "glaciolacustrine deposits": "glaciolacustrine deposit",
    "glaciomarine deposits": "glaciomarine deposit",
    "human-transported matetrial": "human-transported material",
    "debris flow [mudflow]": "debris flow",
    "dip [structural geol.]": "dip [structural geology]",
    "glacial outburst flood [see jokulhlaup]": "glacier outburst flood",
    "metastable slope": "meta-stable slope",
    "translation slide": "translational slide",
    "nueé ardente": "nuée ardente",
    "nets (nonsorted)": "net (nonsorted)",
    "nets (sorted)": "net (sorted)",
    "nonsorted polygons": "nonsorted polygon",
    "stone nets": "stone net",
    "coppice-mound": "coppice mound",
    "dead -ice moraine": "dead-ice moraine",
}


def slug(t):
    return key(variants.get(t, t))


def base(t):
    t = title(t)
    t = variants.get(t, t)
    t = t.replace(" (also called coppice dune)", "").replace(" (pl. tumuli)", "").replace(" (dry wash)", "")
    t = (
        re.sub(
            r" \[(?:mass movement|streams|stratigraphy|intrusive rocks|engineering geology|eng\. geol|soil survey|soil taxonomy|coast|survey|sedimentology|glacial geology|glacial|gilgai|geology|structural geology|structural geol\.|structural geomorphology|tectonic|water|soils|volcanic|geomorphology)\]$",
            "",
            t,
            flags=re.I,
        )
        if t.split(" [")[0]
        not in [
            "stack",
            "cove",
            "gut",
            "headwall",
            "bay",
            "pothole",
            "dip",
            "diatomaceous earth",
            "hummock",
            "flat",
            "rise",
            "crest",
            "terrace",
            "free face",
            "interfluve",
            "dolomite",
            "plug",
            "crater",
            "block",
            "bomb",
            "ash",
            "blue rock",
            "point bar",
            "gut",
            "slope",
        ]
        else t
    )
    return variants.get(t, t)


def node(t):
    t = base(t)
    k = key(t)
    return terms.setdefault(k, {"id": k, "name": t})


def add(o, k, v):
    if v not in o.setdefault(k, []):
        o[k].append(v)


def reference(t):
    a = slug(base(t))
    if a in terms:
        return a
    c = [v for v in terms if v.startswith(a + "-") and key(terms[v]["name"].split(" [")[0]) == a]
    return c[0] if len(c) == 1 else a


def known(t):
    a = reference(t)
    return terms[a] if a in terms else node(t)


def links(o, label, names):
    for name in names.split("|"):
        a = reference(name)
        if a in terms and a != o["id"]:
            add(o, label, a)


# These are search facets only. A word can occur under negation or in a
# contrastive example. Generation prerequisites are independently authored.
def topics(d):
    s = d.lower().split("compare")[0]
    out = {}
    for field, groups in {
        "materials": "limestone dolomite gypsum halite sandstone shale granite basalt lava pumice ash tuff clay silt sand gravel cobble boulder alluvium loess peat till outwash ice permafrost bedrock colluvium coral carbonate marl quartz mud debris organic",
        "shapes": "arcuate asymmetrical asymmetric symmetrical sinuous straight linear elongated elongate streamlined parallel circular elliptical rounded angular conical irregular steep gentle flat shallow deep narrow broad vertical concave convex lobate domed undulating sloping meandering crescent radial branching triangular fan-shaped",
        "processes": "erosion deposition transport weathering subsidence uplift dissolution solution collapse abrasion faulting folding scouring melting freezing thawing heaving deflation sedimentation accretion aggradation inundation flooding glaciation excavation compaction intrusion extrusion crystallization evaporation movement",
        "settings": "coastal marine subaqueous tidal lagoon estuarine fluvial stream river lake glacial glaciofluvial periglacial karst volcanic eolian arid semiarid humid tropical alpine mountainous wetland submarine subglacial supraglacial proglacial",
    }.items():
        ls = [a for a in groups.split() if re.search(r"\b" + a + r"(?:s|y|al|d|ing)?\b", s)]
        if ls:
            out[field] = ls
    return out


def assemble():
    defs = {}
    for n, t, d, e in glossary():
        if "plug. plug dome -" in d:
            d, second = d.split(" plug dome -", 1)
            obj = node("plug dome")
            add(obj, "glossary", n)
            defs[obj["id"]] = second
        o = node(t)
        for page in range(n, e + 1):
            add(o, "glossary", page)
        if title(t) != o["name"]:
            add(o, "labels", t)
        if o["id"] not in defs:
            defs[o["id"]] = d
        m = re.search("not (preferred|recommended)", d[:65])
        if m:
            add(o, "usage", [n, "NP" if m[1] == "preferred" else "NR"])
    for n, s, t, c, fam in table():
        if t == "pothole":
            t = "pothole [geomorphology]"
        if t == "hummock":
            t = "hummock [patterned ground]"
        if t == "dip":
            t = "dip [soil survey]"
        if t == "flat":
            t = "flat [geomorphology]"
        if t == "terrace":
            t = "terrace [geomorphology]"
        if t == "free face":
            t = "free face [geomorphology]"
        if t == "stack":
            t = "stack [coast]" if fam in ["coastal", "subaqueous"] or c == "STK" else "stack [geom]"
        if t == "point bar" and fam in ["coastal", "subaqueous"]:
            t = "point bar [coastal]"
        o = known(t)
        add(o, "lists", [n, s, c.strip("-") or None, fam])
        if base(t) != t and t not in o.get("labels", []):
            add(o, "variants", [n, t])
    for n, t, c in exhibits():
        if t == "dip":
            t = "dip [structural geology]"
        o = known(t)
        add(o, "exhibits", [n, "material-structure" if n <= 202 else "genesis-time"])
        if c:
            add(o, "usage", [n, c])
        if base(t) != t:
            add(o, "variants", [n, t])
    for n in (69, 70):
        for col, r in cols(n, 310):
            t = content(r)
            if t.startswith("Excluded") or t.startswith("APPENDIX"):
                continue
            m = re.match(r"^(.*?)\s*-\s*(NR|NP)\b", t)
            if m:
                term = m[1].strip()
                if "slumping" in term:
                    term = "slump"
                if term == "crest":
                    term = "crest [geomorphology]"
                if term == "net":
                    continue
                obj = known(term)
                add(
                    obj,
                    "excluded",
                    [
                        n,
                        m[2],
                        (
                            "landscape"
                            if term in ["karstland", "peneplain"]
                            else (
                                "landform"
                                if n == 69 or term == "wave-cut terrace"
                                else (
                                    "process"
                                    if n == 70 and term in ["mass wasting", "slump"]
                                    else "microfeature"
                                )
                            )
                        ),
                    ],
                )
                if term == "slump":
                    add(obj, "aliases", "slumping")
                if term != base(term):
                    add(obj, "variants", [n, term])
    add(known("earth dike"), "excluded", [70, None, "anthropogenic"])
    for t, a in synonyms.items():
        o = known(t)
        for v in a.split("|"):
            add(o, "aliases", v)
    morphometry()
    for k, d in defs.items():
        o = terms[k]
        fields = topics(d)
        if fields:
            o["mentions"] = fields
        for m in re.finditer(r"(?i)\bcompare\s*[-:]\s*([^.;]+)", d):
            for v in re.split(r",| and | or ", m[1]):
                links(o, "compare", v.strip())
        if o.get("usage") or re.match(r"(?i)^(?:see|refer to)", d):
            m = re.search(r'(?i)(?:refer to|use|see) (?:synonym )?[" ]*([^\(\);.:]+)', d[:160])
            if m:
                for v in re.split(r",| and | or ", m[1]):
                    links(o, "see", v.strip(' "'))
    for t, see in {
        "doline": "sinkhole",
        "floodwall": "levee",
        "bald": "summit|mountaintop",
        "barrier bar": "longshore bar",
        "interstream divide": "interfluve",
        "offshore bar": "longshore bar|barrier beach",
        "sand ridge": "longshore bar|barrier beach",
        "trough end": "cirque|cove",
        "slump": "rotational landslide|landslide",
        "rotational slump": "rotational landslide",
        "alluvial plain": "flood plain",
        "limestone pavement": "pavement karst",
        "earth dike": "levee|artificial levee",
        "landfill": "sanitary landfill",
        "coalescent fan": "bajada",
        "swell": "swell and swale topography",
        "slide": "landslide",
        "slope wash": "slope alluvium",
        "fan terrace": "fan remnant",
        "fluve": "drainageway",
        "frost polygons": "patterned ground",
        "center third - mountainflank": "mountainflank",
    }.items():
        if reference(t) in terms:
            links(known(t), "see", see)
    for o in terms.values():
        if "usage" in o or "excluded" in o:
            for t, d in synonyms.items():
                if o["id"] in [reference(u) for u in d.split("|")]:
                    links(o, "see", t)
    return defs


# The slope cartoons, drainage diagrams, time, till and grain-size keys
# need their visual axes. Numeric bounds retain this edition's rounding.
def morphometry():
    def link(page, category, labels):
        for item in labels.split("|"):
            name, code = item.split(":")
            add(known(name), "morphometry", [page, category, code or None])

    link(53, "measure", "elevation:|slope aspect:|slope gradient:")
    link(53, "complexity", "simple:S|complex:C")
    link(53, "segment", "lower third:LT|middle third:MT|upper third:UT")
    for x in ["concave", "convex", "linear"]:
        for y in ["concave", "convex", "linear"]:
            s = {"concave": "C", "convex": "V", "linear": "L"}
            link(54, "downslope-across", x + " / " + y + ":" + s[x] + s[y])
    link(54, "profile", "summit:SU|shoulder:SH|backslope:BS|footslope:FS|toeslope:TS")
    link(
        55,
        "hills",
        "interfluve [geomorphology]:IF|crest [geomorphology]:CT|head slope:HS|nose slope:NS|side slope:SS|free face [geomorphology]:FF|base slope:BS",
    )
    link(56, "terraces", "riser:RI|tread:TR")
    link(
        56,
        "mountains",
        "mountaintop:MT|mountainflank:MF|upper third - mountainflank:UT|center third - mountainflank:CT|lower third - mountainflank:LT|free face [geomorphology]:FF|mountainbase:MB",
    )
    link(57, "flat-plains", "dip [soil survey]:DP|rise [geomorphology]:RI|talf:TF")
    link(57, "microrelief", "microhigh:MH|microlow:ML|microslope:MS")
    for i, (m, code) in enumerate(
        zip(
            "annular artificial centripetal dendritic deranged karst parallel pinnate radial rectangular thermokarst trellis".split(),
            "AN AR CE DN DR KA PA PI RA RE TH TR".split(),
        )
    ):
        for pg in [57, 58 + i // 6]:
            link(pg, "drainage", m + " drainage pattern:" + code)
    for page, names in {
        62: "physiographic location|physiographic zone|physiographic division|physiographic province|physiographic section",
        63: "state physiographic area|local physiographic / geographic name|geomorphic description|landscape|landform",
        64: "microfeature|anthroscape|anthropogenic landform|anthropogenic microfeature|surface morphometry",
        65: "elevation|slope aspect|slope gradient|slope complexity|slope shape|slope shape - down slope|slope shape - across slope|hillslope-profile position",
        66: "geomorphic component|geomorphic component - hills|geomorphic component - terraces, stepped landforms|geomorphic component - mountains|geomorphic component - flat plains",
        67: "microrelief|drainage pattern",
    }.items():
        for name in names.split("|"):
            add(known(name), "elements", page)
    for (
        t
    ) in "Cenozoic|Mesozoic|Paleozoic|Quaternary|Tertiary|Neogene|Paleogene|Holocene|Late Wisconsin|Middle Wisconsin|Early Wisconsin|Late Pleistocene|Sangamon|Late Mid Pleistocene|Illinoisan|Middle Mid Pleistocene|Early Mid Pleistocene|Middle Pleistocene|Early Pleistocene|Pleistocene|Pliocene|Miocene|Oligocene|Eocene|Paleocene|Cretaceous|Late Cretaceous|Early Cretaceous|Jurassic|Triassic|Permian|Pennsylvanian|Mississippian|Devonian|Silurian|Ordovician|Cambrian|Precambrian".split(
        "|"
    ):
        add(known(t), "exhibits", [205, "chronology"])
    for location, medium, names in [
        ("proglacial", "terrestrial", "proglacial flow till"),
        ("proglacial", "waterlaid", "waterlaid flow till"),
        (
            "supraglacial",
            "terrestrial",
            "supraglacial flow till|supraglacial melt-out till|ablation till|lowered till|sublimation till",
        ),
        (
            "subglacial",
            "terrestrial",
            "lodgment till|subglacial melt-out till|subglacial flow till|squeeze till|basal till|deformation till|gravity flow till",
        ),
        ("subglacial", "waterlaid", "waterlaid melt-out till|waterlaid flow till|iceberg till"),
    ]:
        add(known(location + " till"), "exhibits", [206, "till"])
        for t in names.split("|"):
            add(known(t), "exhibits", [206, location, medium])
            if t in [
                "ablation till",
                "lowered till",
                "sublimation till",
                "basal till",
                "deformation till",
                "gravity flow till",
            ]:
                add(known(t), "usage", [206, "NP"])
    for kind, entries in [
        (
            "pyroclast",
            "tephra|ash [volcanic]|fine ash|coarse ash|cinders|volcanic bomb|lapilli|volcanic block|scoria|pumice|pumiceous ash",
        ),
        (
            "lithified",
            "fine tuff|coarse tuff|lapillistone|pyroclastic breccia|welded tuff|agglomerate|ignimbrite|volcanic breccia",
        ),
    ]:
        for t in entries.split("|"):
            add(known(t), "exhibits", [207, kind])
    for names, lo, hi in [
        ("fine ash|fine tuff", 0, 0.062),
        ("coarse ash|coarse tuff", 0.062, 2),
        ("cinders|lapilli|lapillistone", 2, 64),
        ("volcanic bomb|volcanic block|pyroclastic breccia", 64, None),
    ]:
        for t in names.split("|"):
            known(t)["gdsGrainMm"] = [lo, hi]


def geography():
    geo = []
    divs = {
        1: "Laurentian Upland",
        2: "Atlantic Plain",
        4: "Appalachian Highlands",
        11: "Interior Plains",
        14: "Interior Highlands",
        16: "Rocky Mountain System",
        20: "Intermontane Plateaus",
        23: "Pacific Mountain",
    }

    def addloc(t, n, rank, parent=None, number=None, code=None, scheme="Fenneman"):
        i = scheme.lower() + "-" + str(len(geo) + 1)
        geo.append(dict(id=i, name=t, page=n, rank=rank, parent=parent, number=number, code=code))
        return i

    divisions = {}
    for n in range(13, 24):
        for r in rows(words(n)):
            t = content([w for w in r if w[0] > 240])
            if n == 22 and t.startswith("Pacific Islands Province"):
                div = addloc("Pacific Rim", n, "division", code="PR", scheme="other")
                prov = addloc("Pacific Islands Province", n, "province", div, code="PI", scheme="other")
                region = "other"
                continue
            if n == 23 and t.startswith("Caribbean Islands Province"):
                div = addloc("Caribbean Basin", n, "division", code="CB", scheme="other")
                prov = addloc("Caribbean Islands Province", n, "province", div, code="CI", scheme="other")
                continue
            if (
                20 <= n <= 22
                and re.search(" Province ", t)
                and not re.match("[0-9]", t)
                and "Physiographic" not in t
            ):
                if "Northern Plateaus" in t:
                    div = divisions[20]
                if "Aleutian" in t:
                    div = divisions[23]
                q = t.split(" Province ")
                prov = addloc(
                    q[0] + " Province",
                    n,
                    "province",
                    div,
                    code=None if q[1] == "--" else q[1],
                    scheme="Wahrhaftig",
                )
                section = None
                continue
            m = re.match(r"^(\d{1,2}|[a-z])\. (.+)", t)
            if not m:
                continue
            num, txt = m.groups()
            if n == 13 and num == "1":
                region = "Fenneman"
            if n == 19 and num == "1":
                region = "Wahrhaftig"
            txt = txt.split(" [")[0].strip().rstrip("- ").strip()
            code = re.search(r" ([A-Z](?: ?[A-Z]){1,2})$", txt)
            if code:
                txt = txt[: code.start()].strip()
            code = code[1].replace(" ", "") if code else None
            if num.isdigit():
                num = int(num)
                if region == "Fenneman" and num in divs:
                    div = divisions[num] = addloc(
                        divs[num],
                        n,
                        "division",
                        code={1: "LU", 2: "AP", 4: "AH", 11: "IN", 14: "IH", 16: "RM", 20: "IP", 23: "PM"}[
                            num
                        ],
                    )
                if region == "Wahrhaftig" and num <= 2:
                    div = divisions[11 if num == 1 else 16]
                if region == "Fenneman" or "Province" in txt:
                    prov = addloc(txt, n, "province", div, num, code, region)
                    section = None
                else:
                    if num in [7, 34, 40, 41]:
                        txt += " section"
                    section = addloc(txt, n, "section", prov, num, code, region)
            else:
                sub = region == "Wahrhaftig" and section
                addloc(txt, n, "subsection" if sub else "section", sub or prov, num, code, region)
    und = addloc("Undesignated", 23, "division", code="UN", scheme="other")
    addloc("Other", 23, "province", und, code="OT", scheme="other")
    for n, a in [(9, "Wisconsin Dells|Blackhawk Island"), (23, "Des Moines Lobe|Pilot’s Knob")]:
        for j, t in enumerate(a.split("|")):
            addloc(t, n, ["state-area", "local-name"][j], scheme="example")
    for region, names in [
        (
            "Till Plains",
            "Steuben Till Plain|Central Ohio Clayey Till Plain|Berea Headlands of the Till Plain|Southern Ohio Loamy Till Plain|Union City-Bloomer Transition Terrain|Whitewater Interlobate Plain|Bellefontaine Upland|Mad River Interlobate Plain|Darby Plain|Columbus Lowland|Illinoian Till Plain|Dissected Illinoian Till Plain|Galion Glaciated Low Plateau",
        ),
        (
            "Huron-Erie Lake Plains",
            "Maumee Lake Plains|Paulding Clay Bottom|Maumee Sand Plains|Woodville Lake-Plain Reefs|Findlay Embayment|Fostoria Lake-Plain Shoals|Clyde and Bellevue-Castalia Karst Plain|Erie Lake Plain|Berea Headlands of the Erie Lake Plain",
        ),
        ("Bluegrass Section", "Outer Bluegrass Region"),
        (
            "Glaciated Allegheny Plateaus",
            "Killbuck-Glaciated Pittsburgh Plateau|Akron-Canton Interlobate Plateau|Illinoian Glaciated Allegheny Plateau|Grand River Low Plateau|Grand River Finger-Lake Plain",
        ),
        (
            "Allegheny Plateaus",
            "Muskingum-Pittsburgh Plateau|Shawnee-Mississippian Plateau|Ironton Plateau|Marietta Plateau|Little Switzerland Plateau",
        ),
    ]:
        parent = addloc(region, 79, "Ohio region", scheme="example")
        for t in names.split("|"):
            addloc(t, 79, "Ohio area", parent, scheme="example")
    for region, names in [
        (
            "Pluvial lake basins",
            "San Agustín Plains|Animas|Cloverdale|Bolsón de los Muertos|Southern Palomas|Hachita-Moscos|Jornada del Muerto|Lower Mimbres River|Playas|Tularosa|Estancia|Encino|Lower Sacramento River|Salt|Portales Valley-Blackwater Draw",
        ),
        (
            "Rio Grande corridor",
            "San Luis|Española|Albuquerque|Socorro|Milligan Gulch|Truth or Consequences|Palomas|Rincon|Mesilla|El Paso del Norte|Hueco Bolson",
        ),
        (
            "Mountains and ranges",
            "Black Range|Capitan Mountains|Jemez Mountains and Valles caldera|Mount Taylor|Organ Mountains|San Andres Range|Sierra Blanca|Sacramento Mountains|Zuni Mountains",
        ),
    ]:
        parent = addloc(region, 82, "New Mexico group", scheme="example")
        for t in names.split("|"):
            addloc(t, 82, "New Mexico example", parent, scheme="example")
    return geo


def main():
    defs = assemble()
    geo = geography()
    source = {
        "document": {
            "title": "Geomorphic Description System",
            "edition": "5.0",
            "date": "2017-08-14",
            "authors": ["P.J. Schoeneberger", "D.A. Wysocki"],
            "publisher": "USDA NRCS",
            "pages": 208,
            "sha256": SHA256,
            "url": "https://www.nrcs.usda.gov/sites/default/files/2022-10/GDS_v5.pdf",
        },
        "pages": pages,
        "environments": sets,
        "physiography": geo,
        "terms": sorted(terms.values(), key=lambda x: x["id"]),
    }
    print(
        "GDS terms",
        len(terms),
        "glossary units",
        len(defs),
        "list records",
        sum(len(o.get("lists", [])) for o in terms.values()),
        "location units",
        len(geo),
    )
    print(
        "Empty",
        [
            o
            for o in terms.values()
            if not set(o) & {"lists", "glossary", "exhibits", "morphometry", "elements", "excluded"}
        ],
    )
    out = pathlib.Path(__file__).resolve().parents[1] / "docs" / "geomorphology" / "gds.json"
    dump = lambda a: json.dumps(a, ensure_ascii=False, separators=(",", ":"))
    raw = ",\n".join(
        "  "
        + dump(k)
        + ": "
        + (
            "[\n    " + ",\n    ".join(map(dump, a)) + "\n  ]"
            if k in ["pages", "terms", "physiography"]
            else dump(a)
        )
        for k, a in source.items()
    )
    blob = ("{\n" + raw + "\n}\n").encode("utf8")
    if args.check:
        if out.read_bytes().replace(b"\r\n", b"\n") != blob:
            raise SystemExit("GDS data differs. Verify the extraction environment and review changed rows.")
    else:
        out.parent.mkdir(exist_ok=True, parents=True)
        out.write_bytes(blob)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=pathlib.Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if hashlib.sha256(args.pdf.read_bytes()).hexdigest() != SHA256:
        parser.error(
            "Different PDF edition or bytes. Do not reuse the coordinate rules without reviewing the source."
        )
    with pdfplumber.open(args.pdf) as pdf:
        main()
