export interface WikiPrehistoricCategory {
  id: string;
  label: string;
  lists: string[];
}

export const WIKI_PREHISTORIC_CATEGORIES: WikiPrehistoricCategory[] = [
  {
    id: 'tetrapods_aerial',
    label: 'Amphibians, Mammals, Birds & Reptiles',
    lists: [
      'List of prehistoric amphibian genera',
      'List of prehistoric mammals',
      'List of fossil bird genera',
      'List of crurotarsan genera',
      'List of pterosaur genera',
      'List of informally named Mesozoic reptiles',
    ],
  },
  {
    id: 'dinosaurs_general',
    label: 'Dinosaurs',
    lists: [
      'List of dinosaur genera',
      'List of informally named dinosaurs',
      'List of dinosaur species on display',
      'Lists of dinosaur specimens',
      'List of non-avian dinosaur species preserved with evidence of feathers',
      'List of fictional dinosaurs',
    ],
  },
  {
    id: 'dinosaurs_location',
    label: 'Dinosaurs by Location',
    lists: [
      'List of African dinosaurs',
      'List of Asian dinosaurs',
      'List of Australian and Antarctic dinosaurs',
      'List of dinosaurs and other Mesozoic reptiles of New Zealand',
      'List of European dinosaurs',
      'List of Indian and Madagascan dinosaurs',
      'List of North American dinosaurs',
      'List of Appalachian dinosaurs',
      'List of archosaurs of the Chinle Formation',
      'List of dinosaurs of the Morrison Formation',
      'List of South American dinosaurs',
    ],
  },
  {
    id: 'marine_corals_echinoderms',
    label: 'Corals & Echinoderms',
    lists: [
      'List of prehistoric hexacoral genera',
      'List of prehistoric octocoral genera',
      'List of prehistoric echinoderm genera',
      'List of prehistoric echinoid genera',
      'List of crinoid genera',
      'List of edrioasteroid genera',
      'List of prehistoric starfish genera',
      'List of prehistoric stylophoran genera',
    ],
  },
  {
    id: 'marine_fish',
    label: 'Prehistoric Fish',
    lists: [
      'Lists of prehistoric fish',
      'List of prehistoric bony fish genera',
      'List of prehistoric cartilaginous fish genera',
      'List of prehistoric jawless fish genera',
      'List of acanthodian genera',
      'List of conodont genera',
      'List of placoderm genera',
    ],
  },
  {
    id: 'marine_other',
    label: 'Other Marine Animals',
    lists: [
      'List of chitinozoan genera',
      'List of eurypterid genera',
      'List of mosasaur genera',
      'List of prehistoric annelid genera',
      'List of prehistoric barnacles',
      'List of prehistoric brittle stars',
      'List of prehistoric bryozoan genera',
      'List of prehistoric chitons',
      'List of prehistoric foraminifera genera',
      'List of ichthyosauromorph genera',
      'List of marine gastropod genera in the fossil record',
      'List of plesiosaur genera',
      'List of prehistoric malacostracans',
      'List of prehistoric medusozoan genera',
      'List of prehistoric nautiloid genera',
      'List of prehistoric ostracod genera',
      'List of prehistoric sea cucumbers',
      'List of prehistoric sponge genera',
      'List of trilobite genera',
    ],
  },
  {
    id: 'location_biota',
    label: 'Paleobiota by Location',
    lists: [
      'Paleobiota of the La Brea Tar Pits, California, United States',
      'Paleobiota of the London Clay, England',
      'List of White Sea biota species by phylum, Russia',
      'Paleobiota of the Hell Creek Formation, northern United States',
      'Paleobiota of the Morrison Formation, western United States',
    ],
  },
  {
    id: 'period_grouping',
    label: 'By Period or Grouping',
    lists: [
      'Largest prehistoric animals',
      'List of Ediacaran genera',
      'List of Late Quaternary prehistoric bird species',
      'List of vertebrate fauna of the Maastrichtian stage',
      'List of Cambrian arthropods',
    ],
  },
];

export interface WikiExtractedTaxon {
  displayName: string;
  queryName: string;
  wikiTitle: string;
  isItalicized: boolean;
}

export interface WikiListExtractionResult {
  resolvedTitle: string;
  taxa: WikiExtractedTaxon[];
  subLists: string[];
}

const NON_TAXON_TITLES = new Set([
  'genus',
  'species',
  'taxon',
  'fossil',
  'holotype',
  'paratype',
  'type species',
  'nomen dubium',
  'nomen nudum',
  'junior synonym',
  'synonym',
  'extinction',
  'extinct',
  'dinosaur',
  'pterosaur',
  'amphibian',
  'mammal',
  'fish',
  'trilobite',
  'cambrian',
  'ordovician',
  'silurian',
  'devonian',
  'carboniferous',
  'permian',
  'triassic',
  'jurassic',
  'cretaceous',
  'paleogene',
  'neogene',
  'quaternary',
  'paleocene',
  'eocene',
  'oligocene',
  'miocene',
  'pliocene',
  'pleistocene',
  'holocene',
  'maastrichtian',
  'campanian',
  'ediacaran',
  'early cretaceous',
  'late cretaceous',
  'early jurassic',
  'middle jurassic',
  'late jurassic',
  'united states',
  'canada',
  'england',
  'russia',
  'china',
  'africa',
  'asia',
  'europe',
  'south america',
  'north america',
  'australia',
  'antarctica',
]);

function cleanQueryName(raw: string): string {
  // Remove Wikipedia disambiguation suffixes like " (dinosaur)" or " (fish)"
  return raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

export async function fetchWikipediaPrehistoricList(
  pageTitle: string,
  signal?: AbortSignal,
): Promise<WikiListExtractionResult> {
  const url =
    `https://en.wikipedia.org/w/api.php?action=parse` +
    `&page=${encodeURIComponent(pageTitle)}` +
    `&prop=text&redirects=1&format=json&formatversion=2&origin=*`;

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Wikipedia returned ${res.status}`);
  }

  const json = await res.json();
  if (json.error || !json.parse?.text) {
    throw new Error(json.error?.info || `Could not parse "${pageTitle}"`);
  }

  const resolvedTitle: string = json.parse.title || pageTitle;
  const doc = new DOMParser().parseFromString(json.parse.text, 'text/html');
  const root = doc.querySelector('.mw-parser-output') || doc.body;

  // Remove navboxes, references, hatnotes, TOC, and edit links
  root
    .querySelectorAll(
      '.navbox, .vertical-navbox, .sistersitebox, .reflist, .references, .mw-references-wrap, .hatnote, .ambox, .toc, .mw-editsection, style, script',
    )
    .forEach((el) => el.remove());

  // Remove sections from "See also" / "References" / "External links" onward
  const stopHeadings = new Set([
    'see also',
    'references',
    'notes',
    'further reading',
    'external links',
    'bibliography',
  ]);
  let pruning = false;
  for (const child of Array.from(root.children)) {
    if (!pruning) {
      const heading = child.matches('h2, .mw-heading2')
        ? child
        : child.querySelector('h2');
      if (heading) {
        const text = heading.textContent?.trim().toLowerCase() || '';
        if (stopHeadings.has(text)) {
          pruning = true;
        }
      }
    }
    if (pruning) {
      child.remove();
    }
  }

  const taxaMap = new Map<string, WikiExtractedTaxon>();
  const subListSet = new Set<string>();

  // Scan list items and table rows (where Wikipedia stores prehistoric lists)
  const links = root.querySelectorAll(
    'li a[href^="/wiki/"], table.wikitable td a[href^="/wiki/"], table.sortable td a[href^="/wiki/"]',
  );

  for (const anchor of Array.from(links)) {
    const href = anchor.getAttribute('href') || '';
    if (!href.startsWith('/wiki/') || href.includes(':')) continue;

    const rawTitle = decodeURIComponent(href.slice('/wiki/'.length).split('#')[0]).replaceAll(
      '_',
      ' ',
    );
    if (!rawTitle) continue;

    // Collect nested "List of ..." or "Paleobiota of ..." links as drill-down sub-lists
    if (/^(Lists? of |Paleobiota of )/i.test(rawTitle)) {
      if (rawTitle.toLowerCase() !== resolvedTitle.toLowerCase()) {
        subListSet.add(rawTitle);
      }
      continue;
    }

    const lower = rawTitle.toLowerCase();
    if (NON_TAXON_TITLES.has(lower)) continue;
    if (/\b(formation|stage|period|epoch|museum|university|county|province|state)\b/i.test(rawTitle)) {
      continue;
    }

    const isItalicized = Boolean(
      anchor.closest('i, em') || anchor.querySelector('i, em'),
    );
    const displayText = anchor.textContent?.trim() || rawTitle;
    const queryName = cleanQueryName(displayText.length >= 3 ? displayText : rawTitle);

    // Filter out single-letter jump links, citations, or numeric entries
    if (queryName.length < 3 || /^\d+$/.test(queryName)) continue;

    // Prefer italicized taxonomic links or capitalized proper names
    if (!isItalicized && !/^[A-Z]/.test(queryName)) continue;

    const key = queryName.toLowerCase();
    if (!taxaMap.has(key)) {
      taxaMap.set(key, {
        displayName: displayText,
        queryName,
        wikiTitle: rawTitle,
        isItalicized,
      });
    }
  }

  // Sort italicized taxonomic names first, then alphabetically
  const taxa = Array.from(taxaMap.values()).sort((a, b) => {
    if (a.isItalicized !== b.isItalicized) return a.isItalicized ? -1 : 1;
    return a.queryName.localeCompare(b.queryName);
  });

  return {
    resolvedTitle,
    taxa,
    subLists: Array.from(subListSet).sort((a, b) => a.localeCompare(b)),
  };
}
