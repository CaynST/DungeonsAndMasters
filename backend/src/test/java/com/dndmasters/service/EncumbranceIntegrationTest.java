package com.dndmasters.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.dndmasters.domain.Ability;
import com.dndmasters.domain.Campaign;
import com.dndmasters.domain.Cell;
import com.dndmasters.domain.EntityKind;
import com.dndmasters.domain.GameEntity;
import com.dndmasters.domain.GameMap;
import com.dndmasters.domain.InventoryItem;
import com.dndmasters.domain.PlayerCharacter;
import com.dndmasters.engine.character.CharacterBuildRequest;
import com.dndmasters.persistence.entity.CharacterEntity;
import com.dndmasters.persistence.mapper.CharacterMapper;
import com.dndmasters.persistence.repository.CharacterRepository;
import com.dndmasters.rules.Edition;
import com.dndmasters.service.action.ActionResult;
import com.dndmasters.service.action.PlayerAction;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/**
 * R-18b: variant encumbrance adjusts a player token's movement allowance and is enforced
 * by the real movement action. Legacy tokens without a character keep their base speed.
 */
@SpringBootTest
@TestPropertySource(properties = "spring.datasource.url=jdbc:sqlite:target/dnd-test.db")
class EncumbranceIntegrationTest {

    private static final double NORMAL_LOAD = 40;
    private static final double ENCUMBERED_LOAD = 60;
    private static final double HEAVILY_ENCUMBERED_LOAD = 120;
    private static final double OVER_MAXIMUM_LOAD = 160;

    @Autowired
    GameService game;

    @Autowired
    CampaignService campaigns;

    @Autowired
    CharacterService characterService;

    @Autowired
    CharacterRepository characters;

    @Autowired
    CharacterMapper characterMapper;

    private PlayerCharacter createLoadedCharacter(long userId, String name, double weightPounds) {
        Map<Ability, Integer> scores = new EnumMap<>(Ability.class);
        // Human adds +1 to every score, so the final Strength is 10 (thresholds 50/100/150 lb).
        scores.put(Ability.STRENGTH, 9);
        scores.put(Ability.DEXTERITY, 14);
        scores.put(Ability.CONSTITUTION, 14);
        scores.put(Ability.INTELLIGENCE, 10);
        scores.put(Ability.WISDOM, 10);
        scores.put(Ability.CHARISMA, 8);
        CharacterBuildRequest request = new CharacterBuildRequest(
                name, Edition.DND_5E_2014, "human", "fighter", "soldier",
                scores, List.of("athletics", "perception"), "leather", "longsword");
        PlayerCharacter character = characterService.create(userId, request);

        CharacterEntity stored = characters.findById(character.getId()).orElseThrow();
        character.setInventory(List.of(
                new InventoryItem("Lastre", "Peso de prueba", "package", 1, weightPounds)));
        CharacterEntity updated = characterMapper.toEntity(character);
        updated.setOwnerId(stored.getOwnerId());
        updated.setCreatedAt(stored.getCreatedAt());
        characters.save(updated);
        return character;
    }

    private Campaign campaignWithCharacter(long userId, String name, double weightPounds) {
        PlayerCharacter character = createLoadedCharacter(userId, name, weightPounds);
        Campaign campaign = game.createCampaign(userId, name);
        game.joinCampaign(campaign.getId(), userId, character.getId());
        return campaign;
    }

    private GameEntity player(Campaign campaign) {
        return campaigns.state(campaign.getId()).getEntities().stream()
                .filter(entity -> entity.getKind() == EntityKind.PLAYER)
                .findFirst().orElseThrow();
    }

    private PlayerAction move(GameEntity actor, int steps) {
        PlayerAction action = new PlayerAction();
        action.setType(PlayerAction.MOVE);
        action.setActorEntityId(actor.getId());
        action.setPath(clearPath(actor, steps));
        return action;
    }

    /**
     * Breadth-first path of exactly {@code steps} free cells from the actor. Generated maps
     * place pillar clusters near the middle band, so a fixed straight line is not reliable.
     */
    private List<Cell> clearPath(GameEntity actor, int steps) {
        GameMap map = campaigns.mapForScene(actor.getSceneId());
        Set<Cell> occupied = new HashSet<>();
        for (GameEntity entity : campaigns.entitiesInScene(actor.getSceneId())) {
            if (entity.isAlive() && entity.getId() != actor.getId()
                    && (entity.getKind() == EntityKind.PLAYER || entity.getKind() == EntityKind.ENEMY)) {
                occupied.add(entity.cell());
            }
        }
        Cell start = actor.cell();
        Map<Cell, Cell> parent = new HashMap<>();
        Map<Cell, Integer> distance = new HashMap<>();
        Deque<Cell> queue = new ArrayDeque<>();
        queue.add(start);
        distance.put(start, 0);
        int[][] directions = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
        Cell target = null;
        while (!queue.isEmpty()) {
            Cell current = queue.poll();
            if (distance.get(current) == steps) {
                target = current;
                break;
            }
            for (int[] direction : directions) {
                Cell next = new Cell(current.x() + direction[0], current.y() + direction[1]);
                if (!map.inBounds(next) || map.blocksMovement(next) || occupied.contains(next)
                        || distance.containsKey(next)) {
                    continue;
                }
                distance.put(next, distance.get(current) + 1);
                parent.put(next, current);
                queue.add(next);
            }
        }
        if (target == null) {
            throw new IllegalStateException("No clear path of " + steps + " steps from " + start);
        }
        LinkedList<Cell> path = new LinkedList<>();
        for (Cell cell = target; !cell.equals(start); cell = parent.get(cell)) {
            path.addFirst(cell);
        }
        return path;
    }

    private PlayerAction dash(GameEntity actor) {
        PlayerAction action = new PlayerAction();
        action.setType(PlayerAction.DASH);
        action.setActorEntityId(actor.getId());
        return action;
    }

    @Test
    void encumberedPlayerLosesTwoSquaresAtTurnStartAndCannotExceedTheAllowance() {
        long userId = 9901L;
        Campaign campaign = campaignWithCharacter(userId, "Encumbered", ENCUMBERED_LOAD);
        GameEntity player = player(campaign);

        campaigns.startTurn(campaign.getId(), player.getId());
        GameEntity refreshed = campaigns.entity(player.getId()).orElseThrow();
        assertThat(refreshed.getData().get("movementMax")).isEqualTo(4);

        ActionResult moved = game.act(campaign.getId(), userId, move(refreshed, 4));
        assertThat(moved.ok()).as(moved.message()).isTrue();
        GameEntity afterMove = campaigns.entity(player.getId()).orElseThrow();
        assertThat(afterMove.getData().get("movementUsed")).isEqualTo(4);

        ActionResult extra = game.act(campaign.getId(), userId, move(afterMove, 1));
        assertThat(extra.ok()).isFalse();
        assertThat(extra.message()).containsIgnoringCase("movimiento");
    }

    @Test
    void heavilyEncumberedPlayerOnlyHasTwoSquares() {
        long userId = 9902L;
        Campaign campaign = campaignWithCharacter(userId, "Heavily Encumbered", HEAVILY_ENCUMBERED_LOAD);
        GameEntity player = player(campaign);

        campaigns.startTurn(campaign.getId(), player.getId());
        GameEntity refreshed = campaigns.entity(player.getId()).orElseThrow();
        assertThat(refreshed.getData().get("movementMax")).isEqualTo(2);

        ActionResult moved = game.act(campaign.getId(), userId, move(refreshed, 2));
        assertThat(moved.ok()).as(moved.message()).isTrue();

        ActionResult extra = game.act(campaign.getId(), userId, move(
                campaigns.entity(player.getId()).orElseThrow(), 1));
        assertThat(extra.ok()).isFalse();
        assertThat(extra.message()).containsIgnoringCase("movimiento");
    }

    @Test
    void overMaximumLoadCannotMoveNormally() {
        long userId = 9903L;
        Campaign campaign = campaignWithCharacter(userId, "Over Maximum", OVER_MAXIMUM_LOAD);
        GameEntity player = player(campaign);
        int startX = player.getX();

        campaigns.startTurn(campaign.getId(), player.getId());
        GameEntity refreshed = campaigns.entity(player.getId()).orElseThrow();
        assertThat(refreshed.getData().get("movementMax")).isEqualTo(0);

        ActionResult blocked = game.act(campaign.getId(), userId, move(refreshed, 1));
        assertThat(blocked.ok()).isFalse();
        assertThat(blocked.message()).containsIgnoringCase("carga");
        assertThat(campaigns.entity(player.getId()).orElseThrow().getX()).isEqualTo(startX);
    }

    @Test
    void legacyTokenWithoutCharacterKeepsBaseSpeed() {
        long userId = 9904L;
        Campaign campaign = campaignWithCharacter(userId, "Legacy Token", OVER_MAXIMUM_LOAD);
        GameEntity player = player(campaign);
        player.setRefId(null);
        campaigns.saveEntity(player);

        campaigns.startTurn(campaign.getId(), player.getId());
        GameEntity refreshed = campaigns.entity(player.getId()).orElseThrow();
        assertThat(refreshed.getData().get("movementMax")).isEqualTo(6);

        ActionResult moved = game.act(campaign.getId(), userId, move(refreshed, 6));
        assertThat(moved.ok()).as(moved.message()).isTrue();
    }

    @Test
    void encumberedPlayerDashesWithTheReducedSpeed() {
        long userId = 9905L;
        Campaign campaign = campaignWithCharacter(userId, "Encumbered Dash", ENCUMBERED_LOAD);
        GameEntity player = player(campaign);

        campaigns.startTurn(campaign.getId(), player.getId());
        ActionResult result = game.act(campaign.getId(), userId, dash(player));

        assertThat(result.ok()).as(result.message()).isTrue();
        GameEntity refreshed = campaigns.entity(player.getId()).orElseThrow();
        assertThat(refreshed.getData().get("movementMax")).isEqualTo(8);
    }

    @Test
    void normalLoadKeepsBaseSpeed() {
        long userId = 9906L;
        Campaign campaign = campaignWithCharacter(userId, "Normal Load", NORMAL_LOAD);
        GameEntity player = player(campaign);

        campaigns.startTurn(campaign.getId(), player.getId());

        assertThat(campaigns.entity(player.getId()).orElseThrow().getData().get("movementMax"))
                .isEqualTo(6);
    }
}
