/**
 * Every 3D scan and photo texture Pelagic uses. All of them are CC0 (public domain): the
 * fetch script checks each licence live and refuses anything else. They are downloaded to
 * assets/raw (not in git) and baked into images under the plugin's assets folder.
 */

export type Role =
	| "cliff" // big backdrop rock faces, placed far back
	| "rock" // reef rocks and boulders in the middle distance
	| "coral"
	| "clam"
	| "starfish"
	| "urchin"
	| "shell"
	| "cucumber"
	| "driftwood"
	| "wreck"
	| "piling"
	| "shrub" // shore plants above the waterline
	| "moray"
	| "crab"
	| "sponge"
	| "fish"; // swimming fish, baked in side view and animated in code

export type ModelAsset = {
	id: string;
	title: string;
	role: Role;
	author: string;
	/** Poly Haven slug, or Sketchfab model uid. */
	source: { site: "polyhaven"; slug: string; res: "1k" | "2k" } | { site: "sketchfab"; uid: string };
};

export type TextureAsset = {
	id: string;
	title: string;
	author: string;
	/** Poly Haven texture slug. */
	slug: string;
	/** What it's used for. */
	use: "sand" | "wet-sand" | "coral-gravel" | "bark" | "cliff";
};

const ph = (slug: string, res: "1k" | "2k" = "1k") => ({ site: "polyhaven" as const, slug, res });
const sf = (uid: string) => ({ site: "sketchfab" as const, uid });

const POLY_HAVEN = "Poly Haven";
const SMITHSONIAN = "Smithsonian Institution";
const PRI = "Digital Atlas of Ancient Life / Paleontological Research Institution";
const FFISH = "ffish.asia / floraZia.com";

export const MODELS: ModelAsset[] = [
	// Shore and backdrop.
	{ id: "cliff-a", title: "Coastal Cliff 01", role: "cliff", author: POLY_HAVEN, source: ph("coastal_cliff_01", "2k") },
	{ id: "cliff-b", title: "Coastal Cliff 02", role: "cliff", author: POLY_HAVEN, source: ph("coastal_cliff_02", "2k") },
	{ id: "cliff-c", title: "Coastal Cliff 04", role: "cliff", author: POLY_HAVEN, source: ph("coastal_cliff_04", "2k") },
	{ id: "rockface-a", title: "Rock Face 01", role: "cliff", author: POLY_HAVEN, source: ph("rock_face_01", "2k") },
	{ id: "rockface-b", title: "Rock Face 02", role: "cliff", author: POLY_HAVEN, source: ph("rock_face_02", "2k") },
	{ id: "rock-a", title: "Coast Rocks 05", role: "rock", author: POLY_HAVEN, source: ph("coast_rocks_05", "2k") },
	{ id: "rock-b", title: "Coast Land Rocks 02", role: "rock", author: POLY_HAVEN, source: ph("coast_land_rocks_02", "2k") },
	{ id: "rock-c", title: "Coast Land Rocks 03", role: "rock", author: POLY_HAVEN, source: ph("coast_land_rocks_03", "2k") },
	{ id: "rock-d", title: "Boulder 01", role: "rock", author: POLY_HAVEN, source: ph("boulder_01", "2k") },
	{ id: "rock-e", title: "Sand Rocks Small 01", role: "rock", author: POLY_HAVEN, source: ph("sand_rocks_small_01", "2k") },
	{ id: "shrub-a", title: "Pachira Aquatica 01", role: "shrub", author: POLY_HAVEN, source: ph("pachira_aquatica_01", "2k") },
	{ id: "shrub-b", title: "Fern 02", role: "shrub", author: POLY_HAVEN, source: ph("fern_02", "1k") },
	{ id: "shrub-c", title: "Bermuda Grass 01", role: "shrub", author: POLY_HAVEN, source: ph("grass_bermuda_01", "1k") },
	{ id: "driftwood-a", title: "Dead Tree Trunk 02", role: "driftwood", author: POLY_HAVEN, source: ph("dead_tree_trunk_02", "1k") },
	{ id: "driftwood-b", title: "Dry Branches Medium 01", role: "driftwood", author: POLY_HAVEN, source: ph("dry_branches_medium_01", "1k") },
	{ id: "driftwood-c", title: "Spiral Driftwood Piece", role: "driftwood", author: "Sketchfab user (CC0)", source: sf("fdba84b0c58f4463ad2d014fc56aae3f") },
	{ id: "wreck", title: "Ship Pinnace", role: "wreck", author: POLY_HAVEN, source: ph("ship_pinnace", "2k") },
	{ id: "piling", title: "Modular Wooden Pier", role: "piling", author: POLY_HAVEN, source: ph("modular_wooden_pier", "1k") },
	{ id: "conch", title: "Lambis Shell", role: "shell", author: POLY_HAVEN, source: ph("lambis_shell", "1k") },

	// Reef: real coral specimens from the Smithsonian's National Museum of Natural History.
	{ id: "coral-elkhorn", title: "Acropora palmata (elkhorn coral)", role: "coral", author: SMITHSONIAN, source: sf("8cb986313c824ac38c373c0fabd0805f") },
	{ id: "coral-table", title: "Madrepora cytherea (table coral)", role: "coral", author: SMITHSONIAN, source: sf("9ff5270cafce4ceab61ce84c41c26faa") },
	{ id: "coral-brain", title: "Diploria labyrinthiformis (grooved brain coral)", role: "coral", author: SMITHSONIAN, source: sf("cbbf64f211f84a7cb62887fec11f54fe") },
	{ id: "coral-honeycomb", title: "Goniastrea favulus", role: "coral", author: SMITHSONIAN, source: sf("526ede8a83f943ee868d6991a6d5a533") },
	{ id: "coral-cauliflower", title: "Pocillopora damicornis", role: "coral", author: SMITHSONIAN, source: sf("662c5b9144334e678b871f1960c03392") },
	{ id: "coral-birdsnest", title: "Seriatopora hystrix", role: "coral", author: SMITHSONIAN, source: sf("b6be88ce19e14e5bb038918d111430d5") },
	{ id: "coral-lace", title: "Stylaster sanguineus", role: "coral", author: SMITHSONIAN, source: sf("4f1ddd8352944d16bf3b821b3e71b473") },
	{ id: "coral-staghorn", title: "Acropora valenciennesi", role: "coral", author: SMITHSONIAN, source: sf("ad2212f48b0047809101354d096a8302") },
	{ id: "coral-lettuce", title: "Agaricia speciosa", role: "coral", author: SMITHSONIAN, source: sf("1a3cfaceedaf42ffbb77209a7d6f5242") },
	{ id: "coral-cabbage", title: "Gemmipora brassica", role: "coral", author: SMITHSONIAN, source: sf("8d7bbce5f0864f9c88f827dd3fe40430") },
	{ id: "coral-finger", title: "Manopora digitata", role: "coral", author: SMITHSONIAN, source: sf("7d31cd0b714748d8af4c2d4e9507c7e8") },
	{ id: "coral-bushy", title: "Acropora prolifera", role: "coral", author: SMITHSONIAN, source: sf("3ee16fd11dcc43abbfc960f8af9b67d6") },
	{ id: "clam-giant", title: "Tridacna squamosa (fluted giant clam)", role: "clam", author: SMITHSONIAN, source: sf("4f08856d40e14a9780a7f7714a4ff5a7") },
	{ id: "clam-boring", title: "Tridacna crocea (boring clam)", role: "clam", author: FFISH, source: sf("af688a0ed6044ab99d0ec20c57fd3b18") },
	{ id: "star-blue", title: "Linckia laevigata (blue sea star)", role: "starfish", author: SMITHSONIAN, source: sf("bb908c03334d47f493955f579fb4313c") },
	{ id: "star-sand", title: "Astropecten scoparius (sand sea star)", role: "starfish", author: FFISH, source: sf("0a9e1faf6a024323991cdcd3f04ed1c6") },
	{ id: "star-bat", title: "Patiria pectinifera (blue bat star)", role: "starfish", author: FFISH, source: sf("14319712a5f445fe8a1eb461eadf6527") },
	{ id: "urchin-slate", title: "Heterocentrotus mamillatus (slate pencil urchin)", role: "urchin", author: PRI, source: sf("32114c05e2674863acedd311c7dee0ab") },
	{ id: "urchin-purple", title: "Heliocidaris crassispina (purple sea urchin)", role: "urchin", author: FFISH, source: sf("4cbc27daa0404b628e3b2f05b59d4f49") },
	{ id: "shell-moon", title: "Naticarius plicatella (moon snail)", role: "shell", author: PRI, source: sf("dbcab7f7cfc74efdb5cc74087ecd8301") },
	{ id: "shell-scallop", title: "Argopecten gibbus (calico scallop)", role: "shell", author: PRI, source: sf("ae909c439e2c42d9a8cce8196513ec9d") },
	{ id: "shell-murex", title: "Phyllonotus globosus (murex)", role: "shell", author: PRI, source: sf("b8a7765d9aeb4f3fa358b93b38e6074f") },
	{ id: "cucumber", title: "Apostichopus japonicus (spiky sea cucumber)", role: "cucumber", author: FFISH, source: sf("6f011a5c78cf4a1296d537156bd2769b") },
	// Fish: whole specimens photographed from every side.
	{ id: "fish-angel", title: "Chaetodontoplus septentrionalis (blue-striped angelfish)", role: "fish", author: FFISH, source: sf("a5c0bb6877184e698c1992e5ce1a69d0") },
	{ id: "fish-parrot", title: "Chlorurus microrhinos (steephead parrotfish)", role: "fish", author: FFISH, source: sf("9026105871bd49069936b6ac569e5c85") },
	{ id: "fish-sweetlips", title: "Diagramma pictum (painted sweetlips)", role: "fish", author: FFISH, source: sf("98f93c21cd194234bf95c82974f6dd77") },
	{ id: "fish-wrasse", title: "Pseudolabrus eoethinus (red naped wrasse)", role: "fish", author: FFISH, source: sf("30a07294d36c4539b23f398e522dd910") },
	{ id: "fish-goatfish", title: "Parupeneus barberinus (dash-and-dot goatfish)", role: "fish", author: FFISH, source: sf("7bcab613023c4ecb94a0d25ce3dac6e5") },
	{ id: "fish-blackfish", title: "Girella punctata (largescale blackfish)", role: "fish", author: FFISH, source: sf("94f65f083839472cba72a142265f0517") },
	{ id: "fish-knifejaw", title: "Oplegnathus fasciatus (barred knifejaw)", role: "fish", author: FFISH, source: sf("ba36863e2c8a4f4fb21f31be423f28aa") },
	{ id: "fish-seaperch", title: "Sebastes ventricosus (blueback seaperch)", role: "fish", author: FFISH, source: sf("97a5468e21994160b93c10b643c1f777") },
	{ id: "fish-surfperch", title: "Ditrema temminckii (sea chub)", role: "fish", author: FFISH, source: sf("09f07baa8fa9496994aef0693ac7bec8") },
	{ id: "fish-pinecone", title: "Monocentris japonica (pinecone fish)", role: "fish", author: FFISH, source: sf("05d3eddea91e4910aa75da63e1bf474e") },
	{ id: "fish-cardinal", title: "Bigeye cardinalfish (バンダイシモチ)", role: "fish", author: FFISH, source: sf("374e8f038c3548f7b20e13428d40aed0") },
	{ id: "fish-threadfin", title: "Nemipterus virgatus (golden threadfin bream)", role: "fish", author: FFISH, source: sf("813928924b2540d28bd69a7634a18b63") },
	{ id: "fish-skipjack", title: "Katsuwonus pelamis (skipjack tuna)", role: "fish", author: FFISH, source: sf("9431157b2fce4ea9a72d9cfe3ce37a6d") },
	{ id: "fish-mackerel", title: "Scomber japonicus (chub mackerel)", role: "fish", author: FFISH, source: sf("14c4b738e74340e395dbf6296a836090") },
	{ id: "fish-jack", title: "Trachurus japonicus (Japanese jack mackerel)", role: "fish", author: FFISH, source: sf("db497866bbbf49eeb6c8e398c2757a38") },
	{ id: "fish-scad", title: "Selar crumenophthalmus (bigeye scad)", role: "fish", author: FFISH, source: sf("65a1c48b7cd84da0bade75c3bf0efd68") },
	{ id: "fish-mullet", title: "Mugil cephalus (flathead mullet)", role: "fish", author: FFISH, source: sf("9ffa796b4f5d46a7b8b180bc9c47d9bb") },
	{ id: "fish-seabream", title: "Acanthopagrus schlegelii (Japanese black seabream)", role: "fish", author: FFISH, source: sf("865614b9b83e412f8d7e7aa0a1757124") },
	{ id: "fish-grunt", title: "Parapristipoma trilineatum (chicken grunt)", role: "fish", author: FFISH, source: sf("476392cb5b8b48bbaf5ee9541168fe4a") },
	{ id: "crab-paddle", title: "Charybdis japonica (Asian paddle crab)", role: "crab", author: FFISH, source: sf("4915ee5a2d9f46af9a24d3b8da505d00") },
	{ id: "crab-manna", title: "Portunus pelagicus (blue manna crab)", role: "crab", author: FFISH, source: sf("6ba084804376461ca7efc1293364f047") },
	{ id: "sponge-basket", title: "Basket sponge", role: "sponge", author: PRI, source: sf("7a5f401aba5645ab96b0c8f10cd32509") },
	{ id: "sponge-bath", title: "Spongia officinalis (bath sponge)", role: "sponge", author: PRI, source: sf("3780c9260b7e49f0ab4582dc3f8f73dd") },
	{ id: "sponge-demo", title: "Recent demosponge", role: "sponge", author: PRI, source: sf("758103c3d9ad4ed183300b537ba73c3f") },
	{ id: "moray", title: "Gymnothorax kidako (brutal moray)", role: "moray", author: FFISH, source: sf("f7b2e7e06e454392bf7d7ab739658d57") },
];

export const TEXTURES: TextureAsset[] = [
	{ id: "sand", title: "Coast Sand 01", author: POLY_HAVEN, slug: "coast_sand_01", use: "sand" },
	{ id: "wet-sand", title: "Damp Beach Sand", author: POLY_HAVEN, slug: "damp_beach_sand", use: "wet-sand" },
	{ id: "coral-gravel", title: "Coral Gravel", author: POLY_HAVEN, slug: "coral_gravel", use: "coral-gravel" },
	{ id: "palm-bark", title: "Bark Willow 02", author: POLY_HAVEN, slug: "bark_willow_02", use: "bark" },
	{ id: "cliff-face", title: "Cliff Side", author: POLY_HAVEN, slug: "cliff_side", use: "cliff" },
];
