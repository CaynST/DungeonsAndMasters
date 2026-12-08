import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Crown, Flag, Skull } from "lucide-react";
import { api, getStoredUser } from "@/lib/api";
import { connectCampaignSocket } from "@/lib/ws";
import { findPath, reachableCells } from "@/lib/pathfinding";
import { CinematicIntro } from "@/components/intro/CinematicIntro";
import { ShopModal } from "@/components/shop/ShopModal";
import { Chronicle } from "@/components/Chronicle";
import { Spinner } from "@/components/ui/Spinner";
import { useGameStore } from "@/store/useGameStore";
import { Board } from "@/components/board/Board";
import { InitiativeTracker } from "@/components/InitiativeTracker";
import { CharacterSheet } from "@/components/CharacterSheet";
import { DmPanel } from "@/components/dm/DmPanel";
import { DiceTray } from "@/components/dice/DiceTray";
import { ActionBar } from "@/components/actions/ActionBar";
import { ConditionBadges } from "@/components/ConditionBadges";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { entityConditions, isIncapacitated } from "@/lib/conditions";
import { classIdOf } from "@/lib/classes";
import { abilityModifier } from "@/lib/utils";
import type { Attack, Cell, GameEvent, PlayerActionPayload } from "@/types/game";

export function Game() {
  const { id } = useParams();
  const campaignId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const state = useQuery({
    queryKey: ["state", campaignId],
    queryFn: () => api.state(campaignId),
    refetchInterval: 4000,
  });

  const {
    selectedEntityId,
    selectEntity,
    pendingCheck,
    setPendingCheck,
    diceRequest,
    requestDice,
    clearDice,
    setDmThinking,
    setActiveEntity,
    addFloatingText,
    setLastAttack,
  } = useGameStore();

  const [mode, setMode] = useState<"move" | "attack">("move");
  const [selectedAttack, setSelectedAttack] = useState<Attack | undefined>();
  const [narration, setNarration] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingAttack, setPendingAttack] = useState<{ targetId: number; targetName: string } | null>(null);
  const [tab, setTab] = useState<"dm" | "party" | "chronicle">("dm");
  const [showIntro, setShowIntro] = useState(() => {
    const key = `intro-played-${campaignId}`;
    return !sessionStorage.getItem(key);
  });

  const intro = useQuery({
    queryKey: ["intro", campaignId],
    queryFn: () => api.intro(campaignId),
    enabled: showIntro,
  });

  const dismissIntro = useCallback(() => {
    sessionStorage.setItem(`intro-played-${campaignId}`, "1");
    setShowIntro(false);
  }, [campaignId]);

  const gameState = state.data;
  const provider = useQuery({
    queryKey: ["provider", campaignId],
    queryFn: async () => {
      const response = await fetch(`/api/campaigns/${campaignId}/provider`);
      return (await response.json()) as { aiProvider: string };
    },
  });

  // Auto-start the adventure once, so the DM gives the intro narration.
  useEffect(() => {
    if (!gameState || started || gameState.scene) return;
    setStarted(true);
    setDmThinking(true);
    api
      .startCampaign(campaignId)
      .then((result) => {
        if (result.narration) setNarration(result.narration);
        if (result.checkRequest) setPendingCheck(result.checkRequest);
        queryClient.invalidateQueries({ queryKey: ["state", campaignId] });
      })
      .finally(() => setDmThinking(false));
  }, [gameState, started, campaignId, queryClient, setPendingCheck, setDmThinking]);

  // Live updates from the WebSocket.
  useEffect(() => {
    const socket = connectCampaignSocket(campaignId, (_event: GameEvent) => {
      queryClient.invalidateQueries({ queryKey: ["state", campaignId] });
      queryClient.invalidateQueries({ queryKey: ["chronicle", campaignId] });
    }, () => {
      // Reconnection: resync full state to avoid divergence.
      queryClient.invalidateQueries({ queryKey: ["state", campaignId] });
      queryClient.invalidateQueries({ queryKey: ["chronicle", campaignId] });
    });
    return () => socket.close();
  }, [campaignId, queryClient]);

  // Track the entity whose turn it is.
  const combat = gameState?.combat ?? null;
  const currentParticipant = combat?.active ? combat.participants[combat.currentTurnIndex] : null;
  useEffect(() => {
    setActiveEntity(currentParticipant?.entityId ?? null);
  }, [currentParticipant?.entityId, setActiveEntity]);

  const currentUser = getStoredUser();
  const myEntity = useMemo(() => {
    if (!gameState) return undefined;
    // Prefer the character this user actually joined with.
    const member = gameState.campaign.members.find((m) => m.userId === currentUser?.id);
    const characterId = member?.characterId;
    if (characterId != null) {
      const own = gameState.entities.find(
        (entity) => entity.kind === "PLAYER" && entity.refId === characterId,
      );
      if (own) return own;
    }
    // Spectator / demo fallback: the first human-controlled token.
    return gameState.entities.find(
      (entity) => entity.kind === "PLAYER" && entity.data?.controller === "PLAYER",
    );
  }, [gameState, currentUser?.id]);

  const isMyTurn = !combat?.active || currentParticipant?.entityId === myEntity?.id;
  const isDowned = Boolean(myEntity?.data?.dying) || Boolean(myEntity?.data?.stable);
  const myCharacter = useMemo(
    () => gameState?.party.find((character) => character.id === myEntity?.refId),
    [gameState?.party, myEntity?.refId],
  );
  const classId = classIdOf(myCharacter?.cls, myCharacter?.creationData);
  const spellbook = classId ? gameState?.spellbook?.[classId] : undefined;
  const spells = spellbook?.spells ?? [];
  const spellSlotsMax = spellbook?.slots ?? 0;
  const spellSlotsUsed = typeof myEntity?.data?.spellSlotsUsed === "number"
    ? myEntity.data.spellSlotsUsed
    : 0;
  const concentrationName = typeof myEntity?.data?.concentrationName === "string"
    ? myEntity.data.concentrationName
    : null;
  const concentrationRounds = typeof myEntity?.data?.concentrationRounds === "number"
    ? myEntity.data.concentrationRounds
    : 0;
  const blessed = Boolean(myEntity?.data?.blessed);
  const bardicInspirationMax = Math.max(1, abilityModifier(myCharacter?.stats.charisma ?? 10));
  const bardicInspirationUsed = typeof myEntity?.data?.bardicInspirationUsed === "number"
    ? myEntity.data.bardicInspirationUsed
    : 0;
  const bardicInspirationUses = Math.max(0, bardicInspirationMax - bardicInspirationUsed);
  const inspirationDie = typeof myEntity?.data?.inspirationDie === "number"
    ? myEntity.data.inspirationDie
    : 0;
  const inspirationPending = Boolean(myEntity?.data?.inspirationPending);
  const hitDiceMax = typeof myEntity?.data?.hitDiceMax === "number"
    ? myEntity.data.hitDiceMax
    : Math.max(1, myCharacter?.level ?? 1);
  const hitDiceRemaining = typeof myEntity?.data?.hitDiceRemaining === "number"
    ? myEntity.data.hitDiceRemaining
    : hitDiceMax;
  const myConditions = useMemo(() => entityConditions(myEntity), [myEntity]);
  const incapacitated = isIncapacitated(myEntity);
  const prone = myConditions.some((condition) => condition.code === "PRONE");
  const deathSuccesses = typeof myEntity?.data?.deathSuccesses === "number" ? myEntity.data.deathSuccesses : 0;
  const deathFailures = typeof myEntity?.data?.deathFailures === "number" ? myEntity.data.deathFailures : 0;
  const canAct = Boolean(myEntity?.alive) && isMyTurn && !isDowned && !incapacitated;

  const spotlightCharacter =
    !combat?.active && gameState && gameState.party.length > 0
      ? gameState.party[
          (((gameState.campaign.spotlightIndex ?? 0) % gameState.party.length) + gameState.party.length) %
            gameState.party.length
        ]
      : null;

  const selectedEntity = gameState?.entities.find((entity) => entity.id === selectedEntityId);
  const selectedAllyName =
    selectedEntity?.kind === "PLAYER" && selectedEntity.id !== myEntity?.id
      ? selectedEntity.name
      : undefined;
  const targetableIds = useMemo(() => {
    if (!gameState || mode !== "attack" || !gameState.combat?.active) return new Set<number>();
    return new Set(
      gameState.entities
        .filter((entity) => entity.kind === "ENEMY" && entity.alive)
        .map((entity) => entity.id),
    );
  }, [gameState, mode]);

  const act = useMutation({
    mutationFn: (action: PlayerActionPayload) => api.act(campaignId, action),
    onMutate: () => setDmThinking(true),
    onSuccess: (result) => {
      setDmThinking(false);
      if (!result.ok) {
        setToast(result.message ?? "No puedes hacer eso ahora mismo");
      }
      if (result.narration) setNarration(result.narration);
      if (result.checkRequest) setPendingCheck(result.checkRequest);

      if (result.roll && result.roll.expression) {
        requestDice(result.roll.expression, result.roll, undefined, () => {});
      }
      if (result.attack && result.attack.hit && result.attack.damage) {
        addFloatingText(result.attack.targetId, `-${result.attack.damage}`, "damage");
        setLastAttack(result.attack);
      }

      queryClient.invalidateQueries({ queryKey: ["state", campaignId] });
      if (result.adventureEnded) {
        setTimeout(() => queryClient.invalidateQueries({ queryKey: ["state", campaignId] }), 600);
      }
    },
    onError: () => setDmThinking(false),
  });

  const rollCheck = useCallback(
    (skill: string, dc: number) => {
      setPendingCheck(null);
      act.mutate({ type: "CHECK", skill, dc, actorEntityId: myEntity?.id });
    },
    [act, myEntity?.id, setPendingCheck],
  );

  const occupiedExcept = useCallback(
    (actorId: number) => {
      const set = new Set<string>();
      gameState?.entities.forEach((e) => {
        if (e.id !== actorId && e.alive && (e.kind === "PLAYER" || e.kind === "ENEMY")) {
          set.add(`${e.x},${e.y}`);
        }
      });
      return set;
    },
    [gameState],
  );

  const onCellClick = useCallback(
    (cell: Cell) => {
      if (!canAct || !myEntity || !gameState?.map) return;
      if (mode !== "move") {
        setToast("Estás en modo atacar. Cambia a Mover para desplazarte.");
        return;
      }
      const path = findPath(gameState.map, { x: myEntity.x, y: myEntity.y }, cell, occupiedExcept(myEntity.id));
      if (!path) {
        setToast("No puedes llegar ahí: el camino está bloqueado.");
        return;
      }
      if (path.length > myEntity.speed) {
        setToast(`No puedes moverte tan lejos: necesitas ${path.length} casillas y solo tienes ${myEntity.speed}.`);
        return;
      }
      act.mutate({ type: "MOVE", actorEntityId: myEntity.id, path });
    },
    [act, canAct, gameState, mode, myEntity, occupiedExcept],
  );

  const onEntityClick = useCallback(
    (entity: { id: number; kind: string }) => {
      selectEntity(entity.id);
    },
    [selectEntity],
  );

  const confirmAttack = useCallback(() => {
    if (!myEntity || !selectedEntity || !canAct) return;
    setPendingAttack({ targetId: selectedEntity.id, targetName: selectedEntity.name });
  }, [canAct, myEntity, selectedEntity]);

  const reachablePaths = useMemo(() => {
    if (!gameState?.map || !myEntity || !canAct || mode !== "move") {
      return new Map<string, Cell[]>();
    }
    return reachableCells(gameState.map, { x: myEntity.x, y: myEntity.y }, occupiedExcept(myEntity.id), myEntity.speed);
  }, [gameState, myEntity, canAct, mode, occupiedExcept]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Derive the pending check from the event log so it survives reloads and reconnects.
  const derivedCheck = useMemo(() => {
    const events = gameState?.recentEvents ?? [];
    for (let i = events.length - 1; i >= 0; i--) {
      const event = events[i];
      if (event.type === "CHECK") return null; // already rolled
      if (event.type === "CHECK_REQUESTED") {
        try {
          const data = JSON.parse(event.dataJson) as { skill?: string; dc?: number };
          if (!data.skill || data.dc == null) return null;
          return { skill: data.skill, dc: data.dc, prompt: `Prueba de ${data.skill} (CD ${data.dc})` };
        } catch {
          return null;
        }
      }
    }
    return null;
  }, [gameState?.recentEvents]);

  const checkPending = derivedCheck ?? pendingCheck;
  const actionBusy = act.isPending;

  if (state.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 text-muted">
        <Spinner />
        <motion.p animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.6, repeat: Infinity }}>
          Despertando a la compañía...
        </motion.p>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Button onClick={() => navigate("/")}>Volver</Button>
      </div>
    );
  }

  const finished = gameState.campaign.status === "FINISHED";

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden">
      {/* Top bar */}
      <header className="flex min-w-0 items-center justify-between gap-2 border-b border-parchment/10 bg-surface/70 px-3 py-2 backdrop-blur sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => navigate("/")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="title-display truncate text-lg font-semibold text-parchment">{gameState.campaign.name}</h1>
            <p className="truncate text-[11px] text-muted">{gameState.scene?.title ?? "Preparando..."}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {gameState.combat?.active && <Badge tone="crimson">Ronda {gameState.combat.round}</Badge>}
          <Badge tone={finished ? "gold" : "emerald"}>
            {finished ? "Aventura completada" : gameState.campaign.phase}
          </Badge>
        </div>
      </header>

      {/* Main grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto p-2 lg:grid-cols-[minmax(0,1fr)_380px] lg:overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          {/* Scene banner */}
          <div className="panel flex items-center justify-between gap-3 p-3">
            <div className="flex items-center gap-2">
              <Flag className="h-4 w-4 text-gold" />
              <span className="text-sm text-muted">
                <span className="text-parchment">{gameState.objective}</span>
              </span>
            </div>
            {gameState.scene?.description && (
              <p className="hidden max-w-xl truncate text-xs italic text-muted xl:block">
                {gameState.scene.description}
              </p>
            )}
          </div>

          {/* Narrative spotlight: whose decision it is out of combat */}
          {spotlightCharacter && (
            <div className="panel-raised flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span
                  className="title-display flex h-8 w-8 items-center justify-center rounded-full border text-sm font-bold"
                  style={{
                    borderColor: spotlightCharacter.color ?? "#C9A227",
                    color: spotlightCharacter.color ?? "#C9A227",
                  }}
                >
                  {spotlightCharacter.name.charAt(0)}
                </span>
                <span className="text-sm text-muted">
                  Es el turno de <span className="font-semibold text-ink">{spotlightCharacter.name}</span>. ¿Qué hace?
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={() => act.mutate({ type: "PASS" })}>
                Pasar turno
              </Button>
            </div>
          )}

          {/* Dying / stabilised banner */}
          {isDowned && myEntity && (
            <div className="panel-raised flex flex-wrap items-center justify-between gap-3 border-[#d0566a]/40 px-4 py-2.5">
              <div className="flex items-center gap-3">
                <Skull className="h-4 w-4 text-[#d0566a]" />
                <span className="text-sm text-[#e8b7c0]">
                  {Boolean(myEntity.data?.stable)
                    ? "Estás estable (inconsciente). Solo puedes terminar el turno."
                    : `Estás moribundo — ${deathSuccesses} éxitos, ${deathFailures} fallos.`}
                </span>
              </div>
              {!Boolean(myEntity.data?.stable) && (
                <Button
                  variant="danger"
                  size="sm"
                  loading={act.isPending}
                  onClick={() => act.mutate({ type: "DEATH_SAVE", actorEntityId: myEntity.id })}
                >
                  Tirar salvación de muerte
                </Button>
              )}
            </div>
          )}

          {/* Board */}
          <div className="panel relative h-[52dvh] min-h-[280px] shrink-0 overflow-hidden sm:h-[58dvh] lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
            <AnimatePresence mode="wait">
              <motion.div
                key={gameState.scene?.id ?? "none"}
                initial={{ opacity: 0, scale: 1.03 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.5 }}
                className="absolute inset-0"
              >
                {gameState.map ? (
                  <Board
                    map={gameState.map}
                    entities={gameState.entities}
                    activeEntityId={currentParticipant?.entityId ?? null}
                    reachablePaths={reachablePaths}
                    selectedEntityId={selectedEntityId}
                    targetableEntityIds={targetableIds}
                    onCellClick={onCellClick}
                    onEntityClick={onEntityClick}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-muted">Sin tablero.</div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Right sidebar with tabs */}
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          <div className="flex gap-1 rounded-lg border border-[#2b2118] bg-[#100d0a] p-1">
            {(
              [
                ["dm", "Dungeon Master"],
                ["party", "Grupo"],
                ["chronicle", "Crónica"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                  tab === id ? "bg-[#c9a227]/15 text-[#e0b84a]" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="h-[62dvh] min-h-[360px] overflow-hidden lg:h-auto lg:min-h-0 lg:flex-1">
            {tab === "dm" && (
              <DmPanel
                dmName={gameState.campaign.dmName}
                dmAvatar={gameState.campaign.dmAvatar}
                narration={narration}
                events={gameState.recentEvents}
                providerId={provider.data?.aiProvider}
                spotlightName={spotlightCharacter?.name}
                busy={act.isPending || isDowned}
                pendingCheck={checkPending}
                onRollCheck={rollCheck}
                onSay={(text) => act.mutate({ type: "DIALOGUE", text, actorEntityId: myEntity?.id })}
              />
            )}

            {tab === "party" && (
              <div className="h-full space-y-3 overflow-y-auto pr-1">
                {gameState.combat?.active && (
                  <InitiativeTracker combat={gameState.combat} entities={gameState.entities} />
                )}
                {gameState.party.length === 0 && (
                  <p className="panel p-4 text-sm text-muted">Aún no hay personajes en la partida.</p>
                )}
                {gameState.party.map((character) => (
                  <CharacterSheet
                    key={character.id}
                    character={character}
                    onUseItem={
                      myEntity?.refId === character.id
                        ? (item) => act.mutate({ type: "USE_ITEM", item, actorEntityId: myEntity.id })
                        : undefined
                    }
                  />
                ))}
              </div>
            )}

            {tab === "chronicle" && <Chronicle campaignId={campaignId} />}
          </div>
        </div>
      </div>

      {/* Action bar */}
      <div className="shrink-0 px-2 pb-2">
        {myEntity && (myConditions.length > 0 || blessed || concentrationName) && (
          <div className="panel mb-2 flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="text-[11px] uppercase tracking-wider text-muted">Estados</span>
            <ConditionBadges conditions={myConditions} />
            {blessed && <Badge tone="gold">Bendito</Badge>}
          </div>
        )}
        <ActionBar
          character={myCharacter}
          canAct={canAct}
          isMyTurn={isMyTurn}
          busy={actionBusy}
          checkPending={Boolean(checkPending)}
          downed={isDowned}
          incapacitated={incapacitated}
          prone={prone}
          bonusUsed={Boolean(myEntity?.data?.bonusUsed)}
          classId={classId}
          secondWindUsed={Boolean(myEntity?.data?.secondWindUsed)}
          raging={Boolean(myEntity?.data?.raging)}
          ragesUsed={typeof myEntity?.data?.ragesUsed === "number" ? myEntity.data.ragesUsed : 0}
          bardicInspirationUses={bardicInspirationUses}
          inspirationDie={inspirationDie}
          inspirationPending={inspirationPending}
          hidden={Boolean(myEntity?.data?.hidden)}
          readied={Boolean(myEntity?.data?.readied)}
          objectInteractionUsed={Boolean(myEntity?.data?.objectInteractionUsed)}
          inCombat={Boolean(combat?.active)}
          hitDiceRemaining={hitDiceRemaining}
          hitDiceMax={hitDiceMax}
          selectedAllyName={selectedAllyName}
          spells={spells}
          spellSlotsMax={spellSlotsMax}
          spellSlotsUsed={spellSlotsUsed}
          concentrationName={concentrationName}
          concentrationRounds={concentrationRounds}
          movementUsed={typeof myEntity?.data?.movementUsed === "number" ? myEntity.data.movementUsed : 0}
          movementMax={
            typeof myEntity?.data?.movementMax === "number"
              ? myEntity.data.movementMax
              : (myCharacter?.effectiveSpeed ?? myEntity?.speed ?? 0)
          }
          actionUsed={Boolean(myEntity?.data?.actionUsed)}
          selectedTargetName={mode === "attack" ? selectedEntity?.name : undefined}
          selectedAttack={selectedAttack}
          onSelectAttack={setSelectedAttack}
          onAttack={confirmAttack}
          onEndTurn={() => act.mutate({ type: "END_TURN", actorEntityId: myEntity?.id })}
          onDialogue={() => act.mutate({ type: "DIALOGUE", text: "El grupo interactúa con la escena." })}
          onQuickRoll={(expression) => act.mutate({ type: "DICE", expression })}
          onDiceRequest={() => act.mutate({ type: "DICE", expression: "1d20" })}
          onOpenShop={() => setShowShop(true)}
          shopOpen={gameState.campaign.shopOpen}
          onCombatAction={(type) => act.mutate({ type, actorEntityId: myEntity?.id })}
          onStandUp={() => act.mutate({ type: "STAND_UP", actorEntityId: myEntity?.id })}
          onSecondWind={() => act.mutate({ type: "SECOND_WIND", actorEntityId: myEntity?.id })}
          onRage={() => act.mutate({ type: "RAGE", actorEntityId: myEntity?.id })}
          onBardicInspiration={() =>
            act.mutate({
              type: "BARDIC_INSPIRATION",
              actorEntityId: myEntity?.id,
              targetEntityId: selectedEntity?.id,
            })
          }
          onUseInspiration={() => act.mutate({ type: "USE_INSPIRATION", actorEntityId: myEntity?.id })}
          onHelp={() =>
            act.mutate({
              type: "HELP",
              actorEntityId: myEntity?.id,
              targetEntityId: selectedEntity?.id,
            })
          }
          onHide={() => act.mutate({ type: "HIDE", actorEntityId: myEntity?.id })}
          onSearch={(skill) =>
            act.mutate({ type: "SEARCH", actorEntityId: myEntity?.id, skill, dc: 12 })
          }
          onReady={() => act.mutate({ type: "READY", actorEntityId: myEntity?.id })}
          onUseObject={(item) =>
            act.mutate({ type: "USE_OBJECT", actorEntityId: myEntity?.id, item })
          }
          onInteract={() =>
            act.mutate({
              type: "INTERACT",
              actorEntityId: myEntity?.id,
              text: "interactúa con un objeto de la escena.",
            })
          }
          onShortRest={() => act.mutate({ type: "SHORT_REST", actorEntityId: myEntity?.id })}
          onLongRest={() => act.mutate({ type: "LONG_REST", actorEntityId: myEntity?.id })}
          onCastSpell={(spellId) =>
            act.mutate({
              type: "CAST_SPELL",
              spell: spellId,
              actorEntityId: myEntity?.id,
              targetEntityId: selectedEntity?.id,
            })
          }
          mode={mode}
          onToggleMode={setMode}
        />
      </div>

      {/* Dice overlay */}
      {diceRequest && <DiceTray roll={diceRequest.result} onComplete={clearDice} />}

      {/* Opening cinematic */}
      {showIntro && intro.data && <CinematicIntro intro={intro.data} onDone={dismissIntro} />}

      {/* Shop */}
      {showShop && <ShopModal campaignId={campaignId} onClose={() => setShowShop(false)} />}

      {/* Attack confirmation */}
      <AnimatePresence>
        {pendingAttack && myEntity && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setPendingAttack(null)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              className="panel-raised w-[min(92vw,420px)] p-5"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 className="title-display text-lg font-semibold text-ink">Confirmar ataque</h3>
              <p className="mt-3 text-sm text-muted">
                <span className="text-ink">{myEntity.name}</span> ataca a{" "}
                <span className="text-[#e06a7a]">{pendingAttack.targetName}</span>
              </p>
              <div className="mt-3 space-y-1.5 rounded-md border border-[#2b2118] bg-[#100d0a] p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Arma</span>
                  <span className="text-ink">{selectedAttack?.name ?? "Golpe"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Bonificador</span>
                  <span className="text-ink">
                    {selectedAttack ? (selectedAttack.attackBonus >= 0 ? "+" : "") + selectedAttack.attackBonus : "+2"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Daño</span>
                  <span className="text-ink">{selectedAttack?.damageExpression ?? "1d4"}</span>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setPendingAttack(null)}>
                  Cancelar
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    act.mutate({
                      type: "ATTACK",
                      actorEntityId: myEntity.id,
                      targetEntityId: pendingAttack.targetId,
                      attack: selectedAttack?.name,
                    });
                    setPendingAttack(null);
                  }}
                >
                  Atacar
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="absolute left-1/2 top-16 z-50 -translate-x-1/2 rounded-lg border border-[#d0566a]/50 bg-[#2a1218] px-4 py-2 text-sm text-[#e8b7c0] shadow-lg"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Completion overlay */}
      <AnimatePresence>
        {finished && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/80"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="panel max-w-lg p-8 text-center"
            >
              <Crown className="mx-auto mb-3 h-10 w-10 text-gold" />
              <h2 className="title-display text-3xl font-bold text-parchment text-glow-gold">
                ¡Aventura Completada!
              </h2>
              <p className="mt-3 text-sm text-muted">
                Habéis recuperado el Relicario de Valdros y sellado la cripta. La compañía vivirá para contarlo.
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <Button variant="primary" onClick={() => navigate("/")}>
                  Volver a la sala
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
