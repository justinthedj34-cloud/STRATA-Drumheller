import type {
  AnatomicalFeatures,
  DietType,
  EraId,
  HabitatType,
  RigTemplate,
  SpeciesColorPalette,
  SpeciesEntry,
} from '../types/paleo';

interface PbdbTaxonRecord {
  oid?: string;
  nam?: string;
  rnk?: number;
  phl?: string; // phylum
  cll?: string; // class
  odl?: string; // order
  fml?: string; // family
  par?: string; // parent taxon
  fea?: number; // first appearance (Ma)
  lea?: number; // last appearance (Ma)
  tei?: string; // early interval
  tli?: string; // late interval
  je?: string;  // ecospace environment (e.g. marine, terrestrial)
  jl?: string;  // life habit (e.g. nektonic, epifaunal, volant)
  jd?: string;  // diet (e.g. carnivore, herbivore, suspension feeder)
}

interface WikiSummary {
  title?: string;
  extract?: string;
}

function hashHue(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 360;
  }
  return h;
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n: number) =>
    lNorm - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

function classifyTaxon(rec: PbdbTaxonRecord, wikiText: string): {
  rigTemplate: RigTemplate;
  habitat: HabitatType;
  diet: DietType;
  era: EraId;
  lengthMeters: number;
  features: AnatomicalFeatures;
} {
  const blob = [
    rec.nam,
    rec.phl,
    rec.cll,
    rec.odl,
    rec.fml,
    rec.par,
    rec.je,
    rec.jl,
    rec.jd,
    wikiText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const maxAge = rec.fea ?? 75;

  // 1. Marine Invertebrates (strictly underwater, 0.35m–1.8m, NEVER dinosaur rigs!)
  const isInvert =
    /trilobit|arthropod|mollusc|cephalopod|ammonit|ammonoid|nautil|orthocer|radiodont|anomalocar|eurypter|brachiopod|echinoderm|crinoid|cnidaria|coral|gastropod|bivalv|opabinia|hallucigenia|burgess/.test(
      blob,
    );
  if (isInvert) {
    let sub: AnatomicalFeatures['invertebrateSubType'] = 'trilobite';
    let len = 0.65;
    if (/ammonit|ammonoid|placenticeras/.test(blob)) {
      sub = 'ammonite';
      len = 0.85;
    } else if (/orthocer|nautil|endocer|camerocer|cephalopod|baculit/.test(blob)) {
      sub = 'orthoceras';
      len = 1.45;
    } else if (/anomalocar|radiodont|opabinia|dinocarid/.test(blob)) {
      sub = 'anomalocaris';
      len = 1.0;
    } else if (/eurypter|sea scorpion|chelicerat/.test(blob)) {
      sub = 'eurypterid';
      len = 1.3;
    }
    return {
      rigTemplate: 'marine_invertebrate',
      habitat: 'aquatic',
      diet: /carniv|predat/.test(blob) ? 'carnivore' : 'filter_feeder',
      era: 'bearpaw_sea',
      lengthMeters: len,
      features: {
        invertebrateSubType: sub,
        tailWeapon: sub === 'trilobite' || sub === 'eurypterid' ? 'telson' : 'none',
        forelimbStyle: sub === 'orthoceras' || sub === 'ammonite' ? 'tentacles' : 'flaps',
      },
    };
  }

  // 2. Pterosaurs / Flying Reptiles
  if (/pterosaur|pterodactyl|azhdarch|quetzalcoatl|rhamphorhynch|volant/.test(blob)) {
    return {
      rigTemplate: 'pterosaur',
      habitat: 'aerial',
      diet: 'piscivore',
      era: maxAge > 140 ? 'morrison_jurassic' : 'drumheller_park',
      lengthMeters: /giant|quetzal|hatzeg/.test(blob) ? 9.5 : 4.2,
      features: { crestStyle: 'pterosaur_crest', forelimbStyle: 'wings' },
    };
  }

  // 3. Marine Reptiles & Armored Paleozoic Fish
  const isMarineVert =
    /mosasaur|plesiosaur|pliosaur|elasmosaur|ichthyosaur|placoderm|dunkleosteus|marine|nektonic|seaway|archelon|protosteg|thalattosaur|nothosaur/.test(
      blob,
    ) ||
    (rec.je && rec.je.toLowerCase().includes('marine'));

  if (isMarineVert) {
    let sub: AnatomicalFeatures['marineSubType'] = 'mosasaur';
    if (/plesiosaur|elasmosaur/.test(blob)) sub = 'plesiosaur';
    else if (/placoderm|dunkleost|arthrod|fish|chondrichth|shark/.test(blob)) sub = 'placoderm';
    else if (/turtle|testudin|archelon|protosteg/.test(blob)) sub = 'turtle';
    return {
      rigTemplate: 'marine_reptile',
      habitat: 'aquatic',
      diet: /herbiv/.test(blob) ? 'omnivore' : 'carnivore',
      era: 'bearpaw_sea',
      lengthMeters: sub === 'turtle' ? 4.0 : 8.5,
      features: { marineSubType: sub, tailWeapon: 'fin', forelimbStyle: 'flippers' },
    };
  }

  // 4. Dinosaurs by Clade (Ceratopsian, Sauropod, Thyreophoran, Theropod, Ornithopod)
  const era: EraId =
    maxAge > 138
      ? 'morrison_jurassic'
      : maxAge > 73
        ? 'drumheller_park'
        : 'horseshoe_canyon';

  if (/ceratops|chasmosaur|centrosaur|triceratops|styracosaur|protoceratops/.test(blob)) {
    return {
      rigTemplate: 'ceratopsian',
      habitat: 'terrestrial',
      diet: 'herbivore',
      era,
      lengthMeters: 6.2,
      features: {
        frillStyle: /centrosaur|styraco/.test(blob) ? 'spiked_corona' : 'heart_fenestrated',
        hornStyle: /tricera|torosaur/.test(blob) ? 'triceratops' : 'chasmosaur',
        dorsalStyle: 'quills',
        forelimbStyle: 'hoofed',
      },
    };
  }

  if (/sauropod|diplodoc|brachiosaur|titanosaur|camarasaur|apatosaur|argentinosaur/.test(blob)) {
    return {
      rigTemplate: 'sauropod',
      habitat: 'terrestrial',
      diet: 'herbivore',
      era: maxAge > 135 ? 'morrison_jurassic' : era,
      lengthMeters: 18.5,
      features: { tailWeapon: 'whip', forelimbStyle: 'hoofed' },
    };
  }

  if (/ankylosaur|nodosaur|stegosaur|thyreophor|kentrosaur|euoplocephal/.test(blob)) {
    const isStego = /stegosaur|kentrosaur|huayangosaur/.test(blob);
    return {
      rigTemplate: 'thyreophoran',
      habitat: 'terrestrial',
      diet: 'herbivore',
      era: isStego ? 'morrison_jurassic' : era,
      lengthMeters: 6.5,
      features: {
        dorsalStyle: isStego ? 'plates' : 'osteoderms',
        tailWeapon: isStego ? 'thagomizer' : 'club',
        forelimbStyle: 'hoofed',
      },
    };
  }

  if (
    /theropod|tyrannosaur|allosaur|dromaeosaur|raptor|spinosaur|abelisaur|carcharodont|ornithomim|troodont|carnosaur|coelurosaur|carnivor/.test(
      blob,
    )
  ) {
    const isSmall = /raptor|dromaeosaur|troodont|compsognath|ornithomim/.test(blob);
    const isSpino = /spinosaur|baryonyx|suchomim/.test(blob);
    return {
      rigTemplate: 'theropod',
      habitat: 'terrestrial',
      diet: isSpino ? 'piscivore' : 'carnivore',
      era,
      lengthMeters: isSpino ? 11.5 : isSmall ? 2.8 : 8.5,
      features: {
        dorsalStyle: isSpino ? 'sail' : isSmall ? 'quills' : 'none',
        crestStyle: 'head_ridge',
        forelimbStyle: isSmall ? 'raptor_feathered' : 'clawed',
      },
    };
  }

  // Default terrestrial ornithischian / ornithopod (Hadrosaur, Iguanodont, Pachycephalosaur)
  const hasTube = /parasauroloph|charonosaur/.test(blob);
  const hasHelmet = /corythosaur|hypacrosaur|lambeosaur|pachycephal/.test(blob);
  return {
    rigTemplate: 'ornithopod',
    habitat: 'terrestrial',
    diet: 'herbivore',
    era,
    lengthMeters: /pachycephal|hypsiloph|dryosaur/.test(blob) ? 3.5 : 8.2,
    features: {
      crestStyle: hasTube ? 'tube_back' : hasHelmet ? 'helmet' : 'head_ridge',
      dorsalStyle: 'tall_ridge',
      forelimbStyle: /iguanodon|camptosaur/.test(blob) ? 'thumb_spike' : 'hoofed',
    },
  };
}

/**
 * Queries the Paleobiology Database (PBDB) with fixed show=attr,app,parent,class,ecospace
 * and enriches the summary from Wikipedia's REST API.
 */
export async function searchPbdbAndWikipedia(
  rawQuery: string,
): Promise<SpeciesEntry[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const pbdbUrl = `https://paleobiodb.org/data1.2/taxa/list.json?name=${encodeURIComponent(
    query,
  )}&show=attr,app,parent,class,ecospace`;

  const res = await fetch(pbdbUrl);
  if (!res.ok) {
    throw new Error('Paleobiology Database request failed.');
  }
  const json = (await res.json()) as { records?: PbdbTaxonRecord[] };
  const records = (json.records || []).slice(0, 6);

  if (records.length === 0) {
    return [];
  }

  const results: SpeciesEntry[] = [];
  for (const rec of records) {
    const genus = (rec.nam || query).split(' ')[0];
    let wikiExtract = '';
    try {
      const wRes = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          genus,
        )}`,
      );
      if (wRes.ok) {
        const wJson = (await wRes.json()) as WikiSummary;
        if (wJson.extract) wikiExtract = wJson.extract;
      }
    } catch {
      // Optional enrichment—proceed cleanly with PBDB data alone
    }

    const classified = classifyTaxon(rec, wikiExtract);
    const hue = hashHue(genus);
    const palette: SpeciesColorPalette = {
      primary: hslToHex(hue, classified.habitat === 'aquatic' ? 38 : 30, 38),
      secondary: hslToHex((hue + 20) % 360, 32, 20),
      belly: hslToHex((hue + 35) % 360, 24, 72),
      accent: hslToHex((hue + 145) % 360, 58, 48),
      beakOrHorn: '#d8caa8',
      eye: '#ebb842',
      pattern:
        classified.rigTemplate === 'marine_invertebrate'
          ? 'banded'
          : classified.habitat === 'aquatic'
            ? 'countershaded'
            : 'mottled',
    };

    const ageStr =
      rec.fea && rec.lea
        ? `${rec.fea.toFixed(1)} – ${rec.lea.toFixed(1)} Ma`
        : rec.fea
          ? `~${rec.fea.toFixed(1)} Ma`
          : 'Deep Time Stratum';

    const clade = rec.fml || rec.odl || rec.cll || rec.par || 'Fossil Taxon';

    results.push({
      id: `pbdb_${genus.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      genus,
      speciesName: rec.nam || genus,
      commonName: `${genus} (PBDB Record)`,
      clade,
      rigTemplate: classified.rigTemplate,
      era: classified.era,
      periodLabel: rec.tei || 'Prehistoric Stratum',
      formation: rec.je ? `${rec.je} Ecospace` : 'PBDB Fossil Record',
      ageMa: ageStr,
      habitat: classified.habitat,
      diet: classified.diet,
      lengthMeters: classified.lengthMeters,
      weightKg: Math.round(Math.pow(classified.lengthMeters, 3) * 14),
      speedMps:
        classified.habitat === 'aerial'
          ? 12.5
          : classified.habitat === 'aquatic'
            ? 6.2
            : 7.4,
      temperament:
        classified.diet === 'carnivore'
          ? 'predator'
          : classified.rigTemplate === 'ceratopsian' ||
              classified.rigTemplate === 'thyreophoran'
            ? 'territorial'
            : 'docile',
      palette,
      features: classified.features,
      paleobiologyNotes:
        wikiExtract ||
        `Verified Paleobiology Database entry classified under ${clade} (${
          rec.cll || rec.phl || 'Chordata'
        }). Environment: ${rec.je || classified.habitat}, life habit: ${
          rec.jl || 'mobile'
        }.`,
      fossilDiscoverySite: 'Paleobiology Database Global Registry',
      isPbdbDiscovered: true,
    });
  }

  return results;
}
