package com.dndmasters.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dndmasters.ai.dm.DmAction;
import com.dndmasters.domain.Campaign;
import com.dndmasters.domain.EntityKind;
import com.dndmasters.domain.GameEntity;
import com.dndmasters.domain.GameEvent;
import com.dndmasters.domain.GamePhase;
import com.dndmasters.domain.GameState;
import com.dndmasters.domain.Scene;
import com.dndmasters.persistence.entity.MapEntity;
import com.dndmasters.persistence.entity.SceneEntity;
import com.dndmasters.persistence.repository.MapEntityRepository;
import com.dndmasters.persistence.repository.SceneRepository;
import com.dndmasters.util.Json;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

/** The DM can build a fresh map/scene mid-adventure without an AI world simulation. */
@SpringBootTest
@TestPropertySource(properties = "spring.datasource.url=jdbc:sqlite:target/dnd-test.db")
class SceneGenerationIntegrationTest {

    @Autowired
    GameService game;

    @Autowired
    CampaignService campaigns;

    @Autowired
    SceneRepository scenes;

    @Autowired
    MapEntityRepository maps;

    @Test
    void generatesAPersistedMapAndSceneAfterTheCurrentOne() {
        Long userId = 9701L;
        Campaign campaign = campaignWithPlayer(userId, "Escena generada");
        GameState before = campaigns.state(campaign.getId());
        int scenesBefore = scenes.findByCampaignIdOrderByOrderIndexAsc(campaign.getId()).size();
        int mapsBefore = maps.findByCampaignId(campaign.getId()).size();

        Scene generated = campaigns.generateScene(campaign.getId(), " DESERT ", "  Las dunas ardientes ");

        assertThat(generated.orderIndex()).isGreaterThan(before.getScene().orderIndex());
        assertThat(scenes.findByCampaignIdOrderByOrderIndexAsc(campaign.getId())).hasSize(scenesBefore + 1);
        assertThat(maps.findByCampaignId(campaign.getId())).hasSize(mapsBefore + 1);

        SceneEntity persisted = scenes.findById(generated.id()).orElseThrow();
        assertThat(persisted.getCampaignId()).isEqualTo(campaign.getId());
        assertThat(persisted.getTitle()).isEqualTo("Las dunas ardientes");
        assertThat(persisted.getKind()).isEqualTo("EXPLORATION");
        assertThat(persisted.getMapId()).isEqualTo(generated.mapId());

        MapEntity map = maps.findById(persisted.getMapId()).orElseThrow();
        assertThat(map.getCampaignId()).isEqualTo(campaign.getId());
        assertThat(map.getTheme()).isEqualTo("desert");
        assertThat(map.getWallsJson()).isNotEqualTo("[]");
    }

    @Test
    void activatesTheGeneratedSceneAndPlacesTheParty() {
        Long userId = 9702L;
        Campaign campaign = campaignWithPlayer(userId, "Escena activa");
        GameState before = campaigns.state(campaign.getId());
        Long characterId = campaigns.characterIdForUser(campaign.getId(), userId);

        Scene generated = campaigns.generateScene(campaign.getId(), "forest", null);

        GameState after = campaigns.state(campaign.getId());
        assertThat(after.getScene().id()).isEqualTo(generated.id());
        assertThat(after.getScene().orderIndex()).isGreaterThan(before.getScene().orderIndex());
        assertThat(after.getMap().getTheme()).isEqualTo("forest");
        assertThat(after.getScene().title()).isEqualTo("Claro del bosque");
        assertThat(campaigns.requireCampaign(campaign.getId()).getActiveSceneId()).isEqualTo(generated.id());
        assertThat(after.getCampaign().getPhase()).isEqualTo(GamePhase.EXPLORATION);

        List<GameEntity> partyTokens = after.getEntities().stream()
                .filter(e -> e.getKind() == EntityKind.PLAYER)
                .toList();
        assertThat(partyTokens).isNotEmpty();
        assertThat(partyTokens).anyMatch(e -> characterId.equals(e.getRefId()));
        for (GameEntity token : partyTokens) {
            assertThat(token.getSceneId()).isEqualTo(generated.id());
            assertThat(after.getMap().inBounds(token.cell())).isTrue();
            assertThat(after.getMap().blocksMovement(token.cell())).isFalse();
        }
        assertThat(partyTokens).extracting(GameEntity::cell).doesNotHaveDuplicates();
    }

    @Test
    void rejectsAnUnknownThemeWithoutPersistingAnything() {
        Long userId = 9703L;
        Campaign campaign = campaignWithPlayer(userId, "Tema inválido");
        int scenesBefore = scenes.findByCampaignIdOrderByOrderIndexAsc(campaign.getId()).size();
        int mapsBefore = maps.findByCampaignId(campaign.getId()).size();

        assertThatThrownBy(() -> campaigns.generateScene(campaign.getId(), "banana", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("banana");

        assertThat(scenes.findByCampaignIdOrderByOrderIndexAsc(campaign.getId())).hasSize(scenesBefore);
        assertThat(maps.findByCampaignId(campaign.getId())).hasSize(mapsBefore);
    }

    @Test
    void appliesTheDmGenerateSceneActionAndRecordsTheEvent() {
        Long userId = 9704L;
        Campaign campaign = campaignWithPlayer(userId, "Acción del DM");

        List<GameEvent> events = game.applyDmActions(campaign.getId(), userId,
                List.of(DmAction.generateScene("cave", "Caverna profunda")));

        GameEvent generated = event(events, "SCENE_GENERATED");
        Map<String, Object> data = Json.readMap(generated.dataJson());
        Long sceneId = ((Number) data.get("sceneId")).longValue();
        assertThat(data.get("theme")).isEqualTo("cave");
        assertThat(data.get("title")).isEqualTo("Caverna profunda");
        assertThat(data.get("orderIndex")).isNotNull();
        assertThat(campaigns.requireCampaign(campaign.getId()).getActiveSceneId()).isEqualTo(sceneId);
        GameState state = campaigns.state(campaign.getId());
        assertThat(state.getScene().id()).isEqualTo(sceneId);
        assertThat(state.getMap().getTheme()).isEqualTo("cave");
        assertThat(state.getEntities()).anyMatch(e -> e.getKind() == EntityKind.PLAYER);
    }

    @Test
    void exposesAGenerateSceneActionMarker() {
        Long userId = 9707L;
        Campaign campaign = campaignWithPlayer(userId, "Marcador de escena");

        List<String> actions = game.applyDmActionNames(campaign.getId(), userId,
                List.of(DmAction.generateScene("tavern", "La taberna del cuervo")));

        assertThat(actions).hasSize(1);
        assertThat(actions.get(0)).startsWith("GENERATE_SCENE:");
        Long sceneId = Long.valueOf(actions.get(0).substring("GENERATE_SCENE:".length()));
        assertThat(campaigns.state(campaign.getId()).getScene().id()).isEqualTo(sceneId);
    }

    @Test
    void dmActionRejectsUnknownThemesCleanly() {
        Long userId = 9705L;
        Campaign campaign = campaignWithPlayer(userId, "Acción inválida");
        int scenesBefore = scenes.findByCampaignIdOrderByOrderIndexAsc(campaign.getId()).size();

        List<GameEvent> events = game.applyDmActions(campaign.getId(), userId,
                List.of(DmAction.generateScene("planeta helado", null)));

        assertThat(scenes.findByCampaignIdOrderByOrderIndexAsc(campaign.getId())).hasSize(scenesBefore);
        GameEvent failed = event(events, "SCENE_GENERATION_FAILED");
        assertThat(Json.readMap(failed.dataJson()).get("reason")).isEqualTo("UNKNOWN_THEME");
        assertThat(game.applyDmActionNames(campaign.getId(), userId,
                List.of(DmAction.generateScene("planeta helado", null))))
                .containsExactly("GENERATE_SCENE_FAILED:UNKNOWN_THEME");
    }

    @Test
    void laterActionsInTheSameResponseUseTheGeneratedScene() {
        Long userId = 9706L;
        Campaign campaign = campaignWithPlayer(userId, "Escena y enemigo");

        game.applyDmActions(campaign.getId(), userId, List.of(
                DmAction.generateScene("ruins", null),
                DmAction.spawnEnemy("Goblin")));

        GameState state = campaigns.state(campaign.getId());
        GameEntity goblin = state.getEntities().stream()
                .filter(e -> e.getKind() == EntityKind.ENEMY && "Goblin".equals(e.getName()))
                .findFirst().orElseThrow();
        assertThat(goblin.getSceneId()).isEqualTo(state.getScene().id());
    }

    private Campaign campaignWithPlayer(Long userId, String name) {
        Campaign campaign = game.createCampaign(userId, name);
        game.joinCampaign(campaign.getId(), userId, null);
        return campaign;
    }

    private GameEvent event(List<GameEvent> events, String type) {
        return events.stream().filter(item -> type.equals(item.type())).findFirst().orElseThrow();
    }
}
