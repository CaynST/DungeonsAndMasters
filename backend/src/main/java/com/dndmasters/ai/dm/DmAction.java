package com.dndmasters.ai.dm;

/** A structured action proposed by the DM. The game engine validates and applies it. */
public record DmAction(
        String type,
        String skill,
        Integer dc,
        Long entityId,
        String enemyName,
        Integer sceneOrder,
        String itemName,
        String location,
        String condition,
        Integer rounds,
        String theme,
        String title) {

    public static DmAction requestCheck(String skill, int dc) {
        return new DmAction("REQUEST_CHECK", skill, dc, null, null, null, null, null, null, null, null, null);
    }

    public static DmAction shiftScene(int order) {
        return new DmAction("SHIFT_SCENE", null, null, null, null, order, null, null, null, null, null, null);
    }

    public static DmAction startCombat() {
        return new DmAction("START_COMBAT", null, null, null, null, null, null, null, null, null, null, null);
    }

    /** Spawns a bestiary monster into the current scene, joining combat when one is active. */
    public static DmAction spawnEnemy(String enemyName) {
        return new DmAction("SPAWN_ENEMY", null, null, null, enemyName, null, null, null, null, null, null, null);
    }

    public static DmAction grantReward(String item) {
        return new DmAction("GRANT_REWARD", null, null, null, null, null, item, null, null, null, null, null);
    }

    public static DmAction endAdventure() {
        return new DmAction("END_ADVENTURE", null, null, null, null, null, null, null, null, null, null, null);
    }

    public static DmAction openShop() {
        return new DmAction("OPEN_SHOP", null, null, null, null, null, null, null, null, null, null, null);
    }

    /** Applies a condition to a token. {@code rounds} omitted means until removed. */
    public static DmAction applyCondition(Long entityId, String condition, Integer rounds) {
        return new DmAction("APPLY_CONDITION", null, null, entityId, null, null, null, null, condition, rounds,
                null, null);
    }

    public static DmAction removeCondition(Long entityId, String condition) {
        return new DmAction("REMOVE_CONDITION", null, null, entityId, null, null, null, null, condition, null,
                null, null);
    }

    /** Marks a token as surprised so it loses its first combat turn. */
    public static DmAction setSurprised(Long entityId) {
        return new DmAction("SET_SURPRISED", null, null, entityId, null, null, null, null, null, null, null, null);
    }

    /**
     * Builds and activates a new procedural scene after the current one. Only a map theme and an
     * optional title are requested; the engine owns every other detail of the map.
     */
    public static DmAction generateScene(String theme, String title) {
        return new DmAction("GENERATE_SCENE", null, null, null, null, null, null, null, null, null,
                theme, title);
    }
}
