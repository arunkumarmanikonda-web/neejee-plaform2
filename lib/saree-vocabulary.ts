export type SareeTermKind = 'tradition' | 'technique' | 'material' | 'fabric'

export interface SareeVocabularyEntry {
  id: string
  name: string
  kind: SareeTermKind
  aliases: readonly string[]
  /** A geographical reference for the glossary, never the provenance of a listed item. */
  origin: string
  cue: string
  description: string
  source?: string
  /** Ambiguous shopper spellings are excluded when matching supplied item evidence. */
  searchOnlyAliases?: readonly string[]
  spellingNote?: string
}

const weavingClusters = 'https://whc.unesco.org/en/tentativelists/5890/'
const nationalHandlooms = 'https://www.handlooms.gov.in/assets/img/EBOOK/Sustainability%20in%20the%20Handloom%20Traditions%20of%20India.pdf'
const textileSurvey = 'https://ignca.gov.in/PDF_data/Report_Mapping_Indian_Textiles.pdf'
const rajasthanCrafts = 'https://handmadeinrajasthan.rajasthan.gov.in/content/industries/handmadeinrajasthandepartment/artandcraft'

export const sareeVocabulary: readonly SareeVocabularyEntry[] = [
  {
    id: 'kalamkari', name: 'Kalamkari', kind: 'technique', aliases: ['kalam kari', 'कलमकारी'],
    origin: 'Srikalahasti and Machilipatnam, Andhra Pradesh',
    cue: 'Drawn and printed patterns',
    description: 'In Andhra Pradesh, some Kalamkari artists draw the designs with a pen. Others print them with carved wooden blocks.',
    source: 'https://hte.rajasthan.gov.in/Website/GOVERNMENTWOMENPOLYTECHNICCOLLEGEUDAIPUR/CONTENTFILES/naynima_2019.pdf',
  },
  {
    id: 'bandhani', name: 'Bandhani', kind: 'technique', aliases: ['bandhni', 'bandhni work', 'bandhini', 'bandhej', 'bandhniya', 'बंधनी', 'बांधनी', 'बंधेज'],
    origin: 'Gujarat and Rajasthan',
    cue: 'Tiny tie-dyed dots',
    description: 'The cloth is tied in tiny knots before dyeing. When the knots are opened, pale dots form flowers, diamonds or lines.',
    source: textileSurvey,
  },
  {
    id: 'leheriya', name: 'Leheriya', kind: 'technique', aliases: ['lehariya', 'leheria', 'lahariya', 'laheria', 'लहरिया'],
    origin: 'Rajasthan, including Jaipur and Jodhpur',
    cue: 'Diagonal stripes',
    description: 'Waves of colour run across the saree. Makers roll, tie and dye the fabric to create the stripes.',
    source: rajasthanCrafts + '/textilework/lahariya.html',
  },
  {
    id: 'ajrakh', name: 'Ajrakh', kind: 'technique', aliases: ['ajrak', 'azrakh', 'ajrakh print', 'अजरख', 'अजरक'],
    origin: 'Kutch in Gujarat, Barmer in Rajasthan and Sindh in Pakistan',
    cue: 'Deep blues and reds',
    description: 'Carved wooden blocks print repeating shapes across the cloth. Deep blue and red are familiar colours in Ajrakh.',
    source: rajasthanCrafts + '/textilework/ajrakhprinting.html',
  },
  {
    id: 'patola', name: 'Patola', kind: 'tradition', aliases: ['patolu', 'patan patola', 'patola silk', 'पटोला'],
    origin: 'Gujarat, especially Patan',
    cue: 'Precise, colourful patterns',
    description: 'In Patan, weavers dye both sets of threads before weaving. The colours meet to form a pattern across the saree.',
    source: weavingClusters,
  },
  {
    id: 'organza', name: 'Organza', kind: 'fabric', aliases: ['organsa', 'ऑर्गेंज़ा', 'ऑर्गेंजा'],
    origin: 'Used across textile traditions',
    cue: 'Sheer and crisp',
    description: 'You can see through a single layer of organza. The fabric holds its shape, giving the pleats a crisp edge.',
    source: 'https://vintagefashionguild.org/resources/item/fabric/organza/',
  },
  {
    id: 'gota-patti', name: 'Gota patti', kind: 'technique', aliases: ['gotapatti', 'gotta patti', 'gota pati', 'gotta pati', 'gota work', 'गोटा पट्टी', 'गोटा पत्ती'],
    origin: 'Rajasthan, including Jaipur',
    cue: 'Shiny ribbon details',
    description: 'Small pieces of shiny ribbon are stitched onto the cloth. The edges catch the light as you move.',
    source: rajasthanCrafts + '/embroidarywork/gotapatti.html',
  },
  {
    id: 'kanchipuram', name: 'Kanchipuram', kind: 'tradition', aliases: ['kanjeevaram', 'kanjivaram', 'kanchivaram', 'kanjevaram', 'kancheepuram', 'kanjivaram silk', 'kanchi pattu', 'कांजीवरम', 'कांचीपुरम'],
    origin: 'Kanchipuram, Tamil Nadu',
    cue: 'Silk with bold borders',
    description: 'The border and the end worn over the shoulder often contrast with the body. Look closely and you may see a row of little temple shapes.',
    source: weavingClusters,
  },
  {
    id: 'dharmavaram', name: 'Dharmavaram', kind: 'tradition', aliases: ['dharmavaram pattu', 'dharmavaram silk', 'dharmavram', 'धर्मावरम'],
    origin: 'Dharmavaram, Andhra Pradesh',
    cue: 'Broad silk borders',
    description: 'A wide border frames the saree, and the end worn over the shoulder often has an elaborate design. Some change colour as they catch the light.',
    source: 'https://www.indiahandloombrand.gov.in/pages/downloadFile/dharmavaram-saree.pdf',
  },
  {
    id: 'maheshwari', name: 'Maheshwari', kind: 'tradition', aliases: ['maheswari', 'maheshvari', 'maheshwar saree', 'maheshwar sari', 'माहेश्वरी', 'महेश्वरी'],
    origin: 'Maheshwar, Madhya Pradesh',
    cue: 'Fine stripes and checks',
    description: 'These light sarees from Maheshwar often have narrow stripes or checks. Bands of colour draw the eye to the shoulder end.',
    source: 'https://www.incredibleindia.gov.in/en/madhya-pradesh/maheshwar-sarees-and-fabrics',
  },
  {
    id: 'banarasi', name: 'Banarasi', kind: 'tradition', aliases: ['banarsi', 'benarasi', 'banarashi', 'banaras brocade', 'banaras silk', 'benares brocade', 'बनारसी'],
    origin: 'Varanasi and its weaving region, Uttar Pradesh',
    cue: 'Woven flowers and vines',
    description: 'In Varanasi, weavers work patterns into the cloth itself. Look for small flowers, curling vines or a richly patterned shoulder end.',
    source: 'https://www.handicrafts.nic.in/CmsUpload/12222017102212GI%20BOOK%20FINAL%202-5-17_resized.pdf',
  },
  {
    id: 'gharchola', name: 'Gharchola', kind: 'tradition', aliases: ['ghar chola', 'gharcholu', 'gharcholu saree', 'ghar cholu', 'घरचोला'],
    origin: 'Gujarat',
    cue: 'Dots inside shiny checks',
    description: 'On this traditional Gujarati wedding saree, lines of metallic thread form squares. Small tie-dyed dots fill the spaces between them.',
    source: 'https://tisser.in/tisser-crafts/gujarat/publication.html',
  },
  {
    id: 'chikankari', name: 'Chikankari', kind: 'technique', aliases: ['chikan kari', 'chikankary', 'chikan embroidery', 'lucknowi chikan', 'चिकनकारी'],
    origin: 'Lucknow and the Awadh region, Uttar Pradesh',
    cue: 'Soft floral embroidery',
    description: 'This embroidery from Lucknow uses fine stitches to shape flowers and leaves. Some petals sit raised while others show through like soft shadows.',
    source: 'https://www.incredibleindia.gov.in/en/uttar-pradesh/lucknow/witness-the-rich-culture-while-shopping-in-lucknow',
  },
  {
    id: 'chanderi', name: 'Chanderi', kind: 'tradition', aliases: ['chaderi', 'chandheri', 'chandery', 'चंदेरी'],
    origin: 'Chanderi, Madhya Pradesh',
    cue: 'Light fabric with fine borders',
    description: 'Chanderi sarees often let a little light through. Look for a fine border or small designs woven into the cloth.',
    source: weavingClusters,
  },
  {
    id: 'kota-doria', name: 'Kota Doria', kind: 'tradition', aliases: ['kota dorea', 'kota doriya', 'kotadoria', 'kotadoriya', 'kota doriyah', 'कोटा डोरिया'],
    origin: 'Kaithoon and the Kota region, Rajasthan',
    cue: 'Tiny square checks',
    description: 'Hold one layer up to the light and you can see tiny squares in the weave. They give the fabric its open, airy look.',
    source: nationalHandlooms,
  },
  {
    id: 'paithani', name: 'Paithani', kind: 'tradition', aliases: ['paithni', 'paithanee', 'paithani silk', 'पैठणी', 'पैठनी'],
    origin: 'Paithan and Yeola, Maharashtra',
    cue: 'Colourful woven birds and flowers',
    description: 'Look at the border and the end worn over the shoulder. They can feature peacocks, parrots or flowers woven in bright colours.',
    source: weavingClusters,
  },
  {
    id: 'pochampally', name: 'Pochampally', kind: 'tradition', aliases: ['pochampalli', 'pochampally ikat', 'pochampally ikkat', 'pochampalle', 'pochampaly', 'पोचमपल्ली', 'पोचमपल्ली इकत'],
    origin: 'Bhoodan Pochampally and the surrounding weaving area, Telangana',
    cue: 'Patterns woven in colour',
    description: 'The threads are dyed in sections before weaving. The coloured sections line up to form the design.',
    source: 'https://www.indiahandloombrand.gov.in/pages/downloadFile/pochampally-ikat-dress-material.pdf',
  },
  {
    id: 'kasavu', name: 'Kasavu', kind: 'tradition', aliases: ['kasabu', 'kasav', 'kasavu saree', 'kasavu sari', 'कसावु', 'कसावू', 'കസവ്'],
    origin: 'Kerala, including Balaramapuram',
    cue: 'Cream with a golden edge',
    description: 'The classic Kerala saree pairs a cream or off-white body with a shining border. Kasavu is the metallic thread used in that edge.',
    source: 'https://www.indiahandloombrand.gov.in/pages/downloadFile/balaramapuram-cotton-saree.pdf',
  },
  {
    id: 'bhagalpuri', name: 'Bhagalpuri', kind: 'tradition', aliases: ['bhagalpuri silk', 'bhagalpur silk', 'bhagalpur tussar', 'bhagalpuri tussar', 'bhagalpuri tasar', 'भागलपुरी'],
    origin: 'Bhagalpur, Bihar',
    cue: 'Silks from Bhagalpur',
    description: 'Many sarees from Bhagalpur in Bihar use textured tussar silk. The exact fibre varies from piece to piece.',
    source: nationalHandlooms,
  },
  {
    id: 'tussar', name: 'Tussar silk', kind: 'material', aliases: ['tussar', 'tasar', 'tassar', 'tussah', 'tusser', 'tussore', 'tussur', 'tasar silk', 'टसर', 'तसर'],
    origin: 'Several silk-producing regions, including eastern and central India',
    cue: 'Silk with a textured finish',
    description: 'Undyed tussar silk often has a warm tan colour. Its surface has a visible texture.',
    source: nationalHandlooms,
  },
  {
    id: 'jamdani', name: 'Jamdani', kind: 'technique', aliases: ['jamdhani', 'jaamdani', 'dhakai jamdani', 'jam danni', 'जामदानी', 'জামদানি'],
    origin: 'The Bengal region, especially around Dhaka in Bangladesh, with related traditions elsewhere',
    cue: 'Small patterns that seem to float',
    description: 'Weavers add coloured threads wherever a design appears. Against the fine cloth, the little shapes seem to float.',
    source: 'https://ich.unesco.org/en/RL/traditional-skills-of-weaving-jamdani-00879',
  },
  {
    id: 'gadwal', name: 'Gadwal', kind: 'tradition', aliases: ['gadwaal', 'gadwala', 'gadval', 'गडवाल', 'गदवाल'],
    searchOnlyAliases: ['gharwal'],
    spellingNote: 'Searching for “Gharwal”? Gadwal sarees are associated with Telangana. Garhwal is a separate region in Uttarakhand.',
    origin: 'Gadwal, Telangana',
    cue: 'Cotton with a silk edge',
    description: 'A classic Gadwal saree pairs a cotton body with a silk border and shoulder end. You can see where the colour and texture change.',
    source: 'https://www.indiahandloombrand.gov.in/pages/downloadFile/gadwal-saree.pdf',
  },
  {
    id: 'muga', name: 'Muga silk', kind: 'material', aliases: ['muga', 'mooga', 'moonga silk', 'moonga silkj', 'munga silk', 'mugha silk', 'मूगा सिल्क', 'मूगा रेशम'],
    origin: 'Assam and neighbouring parts of northeast India',
    cue: 'Naturally golden silk',
    description: 'Muga silk from Assam has a naturally golden colour. Even plain cloth has a warm glow.',
    source: 'https://hts.assam.gov.in/sites/default/files/swf_utility_folder/departments/hts_medhassu_in_oid_3/menu/document/Handloom%20Policy.pdf',
  },
  {
    id: 'ikat', name: 'Ikat', kind: 'technique', aliases: ['ikkat', 'ikat weave', 'ikath', 'इकत'],
    origin: 'Practised in many regions, including Telangana, Odisha and Gujarat',
    cue: 'Patterns dyed into the threads',
    description: 'The threads are tied and dyed before the saree is woven. The colours come together on the loom to form the pattern.',
    source: textileSurvey,
  },
  {
    id: 'baluchari', name: 'Baluchari', kind: 'tradition', aliases: ['baluchori', 'baluchuri', 'बालूचरी'],
    origin: 'West Bengal, historically Baluchar and now also Bishnupur',
    cue: 'Woven figures and scenes',
    description: 'Look at the end that falls over the shoulder. Small woven figures tell stories inside decorative borders.',
    source: 'https://www.prod.incredibleindia.gov.in/content/incredible-india-v2/en/destinations/bishnupur/baluchari-sarees.html',
  },
  {
    id: 'mysore-silk', name: 'Mysore silk', kind: 'tradition', aliases: ['mysuru silk', 'मैसूर सिल्क'],
    origin: 'Mysuru, Karnataka',
    cue: 'Smooth silk with a contrasting edge',
    description: 'A familiar Mysore silk saree has a smooth, shiny body. A contrasting border, often woven with metallic thread, frames the edge.',
    source: textileSurvey,
  },
  {
    id: 'cotton', name: 'Cotton', kind: 'material', aliases: ['cotton yarn', 'कॉटन', 'सूती'],
    origin: 'Used across textile traditions',
    cue: 'Soft or crisp to the touch',
    description: 'Cotton comes from the cotton plant. The thickness of the threads and how they are woven change how soft or crisp a saree feels.',
  },
  {
    id: 'linen', name: 'Linen', kind: 'material', aliases: ['flax linen', 'लिनन'],
    origin: 'Used across textile traditions',
    cue: 'Fabric with natural creases',
    description: 'Linen is made from the flax plant. Its natural creases are easiest to see on a plain saree.',
  },
  {
    id: 'silk', name: 'Silk', kind: 'material', aliases: ['रेशम', 'silks'],
    origin: 'Used across textile traditions',
    cue: 'A soft sheen',
    description: 'Silkworms produce the fibre used to make silk. Mulberry, tussar and muga are different kinds, each with its own texture and sheen.',
  },
]

/** Keep Indic vowel signs intact while making Latin spellings accent-insensitive. */
export function normalizeSareeText(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()
}

function paddedPhrase(text: string): string {
  return ' ' + normalizeSareeText(text) + ' '
}

const searchIndex = sareeVocabulary.map(term => ({
  term,
  names: [term.id, term.name, ...term.aliases].map(paddedPhrase),
  suggestions: (term.searchOnlyAliases ?? []).map(paddedPhrase),
}))

/** Whole words and phrases only. Set includeSuggestions to false for supplied item metadata. */
export function findSareeTerms(text: string, includeSuggestions = true): SareeVocabularyEntry[] {
  const input = paddedPhrase(text)
  return searchIndex
    .filter(({ names, suggestions }) => names.some(name => input.includes(name))
      || (includeSuggestions && suggestions.some(name => input.includes(name))))
    .map(({ term }) => term)
}

export function findSareeTraditions(text: string, includeSuggestions = true): SareeVocabularyEntry[] {
  return findSareeTerms(text, includeSuggestions).filter(term => term.kind === 'tradition')
}
