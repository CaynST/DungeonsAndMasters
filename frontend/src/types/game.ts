export interface Stats {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
}

export interface Attack {
  name: string;
  attackBonus: number;
  damageExpression: string;
  range: number;
  ranged: boolean;
}

export type SpellKind = "ATTACK" | "SAVE" | "AUTO" | "HEAL" | "BUFF" | "AREA";

export interface Spell {
  id: string;
  name: string;
  level: number;
  school: string;
  description: string;
  range: number;
  kind: SpellKind;
  damage?: string;
  damageType?: string;
  saveAbility?: string;
  heal?: string;
  buff?: string;
  components?: string;
  material?: string;
  bonusAction: boolean;
  concentration: boolean;
}

export interface Spellbook {
  spells: Spell[];
  slots: number;
}

export interface InventoryItem {
  name: string;
  description?: string;
  icon?: string;
  quantity: number;
  /** Unit weight in pounds; legacy payloads omit it and are treated as zero. */
  weight?: number;
}

export interface PlayerCharacter {
  id: number;
  ownerId?: number;
  name: string;
  cls: string;
  race: string;
  level: number;
  hp: number;
  maxHp: number;
  ac: number;
  stats: Stats;
  speed: number;
  color?: string;
  icon?: string;
  portrait?: string;
  attacks: Attack[];
  inventory: InventoryItem[];
  predefined: boolean;
  creationData?: Record<string, unknown>;
  gold?: number;
  silver?: number;
  copper?: number;
  /** Total carried weight in pounds, computed by the backend. */
  carriedWeight?: number;
  /** SRD carrying capacity in pounds (Strength × 15). */
  carryingCapacity?: number;
  /** True when the carried weight exceeds the maximum load (Strength × 15). */
  encumbered?: boolean;
  /** Walking speed after variant encumbrance, in 5-ft squares (backend-authoritative). */
  effectiveSpeed?: number;
  /** Variant encumbrance band computed by the backend. */
  encumbranceLevel?: "NORMAL" | "ENCUMBERED" | "HEAVILY_ENCUMBERED" | "OVER_MAXIMUM";
}

export type EntityKind = "PLAYER" | "ENEMY" | "NPC" | "ITEM";

export interface GameEntity {
  id: number;
  sceneId: number;
  mapId: number;
  kind: EntityKind;
  refId?: number;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ac: number;
  speed: number;
  color?: string;
  icon?: string;
  portrait?: string;
  alive: boolean;
  data: Record<string, unknown>;
}

export interface Cell {
  x: number;
  y: number;
}

export interface Door extends Cell {
  open: boolean;
}

export interface Decor extends Cell {
  icon: string;
  kind: string;
}

export interface GameMap {
  id: number;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  theme?: string;
  walls: Cell[];
  doors: Door[];
  obstacles: Cell[];
  decor: Decor[];
}

export interface Scene {
  id: number;
  campaignId: number;
  orderIndex: number;
  title: string;
  description: string;
  kind: string;
  imagePrompt?: string;
  imageUrl?: string;
  mapId?: number;
}

export interface CombatParticipant {
  id?: number;
  entityId: number;
  name: string;
  kind: EntityKind;
  initiative: number;
  orderIndex: number;
  alive: boolean;
}

export interface CombatState {
  id?: number;
  campaignId: number;
  sceneId?: number;
  active: boolean;
  round: number;
  currentTurnIndex: number;
  status: string;
  participants: CombatParticipant[];
}

export type CampaignStatus = "LOBBY" | "ACTIVE" | "FINISHED";
export type CampaignStatusFilter = "ALL" | CampaignStatus;
export type GamePhase = "INTRO" | "EXPLORATION" | "SOCIAL" | "COMBAT" | "BOSS" | "COMPLETE";

export interface CampaignMember {
  id: number;
  userId: number;
  displayName: string;
  characterId?: number;
  characterName?: string;
  role: string;
  ready: boolean;
}

export interface Campaign {
  id: number;
  name: string;
  setting?: string;
  description?: string;
  dmName: string;
  dmAvatar?: string;
  image?: string;
  status: CampaignStatus;
  phase: GamePhase;
  activeSceneId?: number;
  createdBy?: number;
  edition?: string;
  premise?: string;
  villain?: string;
  objective?: string;
  spotlightIndex?: number;
  shopOpen?: boolean;
  members: CampaignMember[];
}

/** One page of the paginated campaign listing exposed by {@code GET /api/campaigns/page}. */
export interface CampaignPage {
  content: Campaign[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface GameEvent {
  id: number;
  campaignId: number;
  sceneId?: number;
  sequence: number;
  type: string;
  actor?: string;
  message: string;
  dataJson: string;
  createdAt: string;
}

export interface GameState {
  campaign: Campaign;
  scene: Scene | null;
  map: GameMap | null;
  entities: GameEntity[];
  party: PlayerCharacter[];
  combat: CombatState | null;
  recentEvents: GameEvent[];
  objective?: string;
  spellbook?: Record<string, Spellbook>;
}

export interface CheckRequest {
  skill: string;
  dc: number;
  actorEntityId?: number;
  prompt?: string;
}

export interface DiceRoll {
  expression: string;
  rolls: number[];
  modifier: number;
  total: number;
  natural20: boolean;
  natural1: boolean;
}

export interface AttackOutcome {
  attackerId: number;
  attackerName: string;
  targetId: number;
  targetName: string;
  attack: string;
  roll: number;
  total: number;
  ac: number;
  hit: boolean;
  critical: boolean;
  fumble: boolean;
  damage?: number;
  damageRolls?: number[];
  hpAfter?: number;
  dead?: boolean;
}

export interface ActionResult {
  ok: boolean;
  message?: string;
  narration?: string;
  events: GameEvent[];
  checkRequest?: CheckRequest | null;
  roll?: DiceRoll | null;
  attack?: AttackOutcome | null;
  dmActions: string[];
  adventureEnded: boolean;
}

export interface User {
  id: number;
  username: string;
  displayName: string;
  avatar?: string;
  role?: string;
}

// ---- Character creation (SRD) ----

export interface SpeciesView {
  id: string;
  name: string;
  speed: number;
  size: string;
  abilityBonuses: Record<string, number>;
  darkvision: boolean;
  description: string;
}

export interface ClassView {
  id: string;
  name: string;
  hitDie: string;
  skillChoiceCount: number;
  skillChoices: string[];
  savingThrows: string[];
  startingArmor: string;
  weapons: string[];
  primaryAbility: string;
  description: string;
  subclasses: string[];
}

export interface BackgroundView {
  id: string;
  name: string;
  skills: string[];
  abilityBonuses: Record<string, number>;
  description: string;
}

export interface RulesetView {
  edition: string;
  displayName: string;
  species: SpeciesView[];
  classes: ClassView[];
  backgrounds: BackgroundView[];
}

export interface AbilityScores {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
}

export interface CreateCharacterPayload {
  name: string;
  edition: string;
  speciesId: string;
  classId: string;
  subclass?: string;
  backgroundId: string;
  scores: AbilityScores;
  skills: string[];
  armor?: string;
  weapon?: string;
  fightingStyle?: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface ShopItem {
  id: string;
  name: string;
  kind: string;
  price: number;
  icon: string;
  description: string;
  /** Unit weight in pounds. */
  weight: number;
}

export interface ShopView {
  characterId: number;
  gold: number;
  silver: number;
  copper: number;
  carriedWeight: number;
  carryingCapacity: number;
  encumbered: boolean;
  items: ShopItem[];
  inventory: InventoryItem[];
}

export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  role: string;
  avatar?: string;
  characterCount: number;
}

export interface AdminCampaign {
  id: number;
  name: string;
  edition: string;
  status: string;
  memberCount: number;
  owner: string;
}

export interface AdminCharacter {
  id: number;
  name: string;
  race: string;
  cls: string;
  level: number;
  hp: number;
  maxHp: number;
  predefined: boolean;
  owner: string;
}

export interface CampaignIntro {
  title: string;
  image?: string;
  setting?: string;
  villain?: string;
  objective?: string;
  premise: string[];
  party: { name: string; race: string; cls: string; color?: string; portrait?: string }[];
  spotlight?: string;
}

export interface PlayerActionPayload {
  type: string;
  actorEntityId?: number;
  targetEntityId?: number;
  path?: Cell[];
  attack?: string;
  skill?: string;
  dc?: number;
  expression?: string;
  text?: string;
  item?: string;
  spell?: string;
}
