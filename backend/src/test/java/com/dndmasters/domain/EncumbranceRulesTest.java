package com.dndmasters.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** R-18b: SRD variant encumbrance thresholds expressed in 5-ft grid squares. */
class EncumbranceRulesTest {

    @Test
    void atOrBelowStrengthTimesFiveIsNormal() {
        assertThat(EncumbranceRules.level(10, 50)).isEqualTo(EncumbranceRules.Level.NORMAL);
        assertThat(EncumbranceRules.level(10, 0)).isEqualTo(EncumbranceRules.Level.NORMAL);
        assertThat(EncumbranceRules.effectiveSpeed(6, 10, 50)).isEqualTo(6);
    }

    @Test
    void aboveStrengthTimesFiveReducesSpeedByTenFeet() {
        assertThat(EncumbranceRules.level(10, 50.5)).isEqualTo(EncumbranceRules.Level.ENCUMBERED);
        assertThat(EncumbranceRules.level(10, 100)).isEqualTo(EncumbranceRules.Level.ENCUMBERED);
        assertThat(EncumbranceRules.effectiveSpeed(6, 10, 51)).isEqualTo(4);
        assertThat(EncumbranceRules.speedPenaltySquares(6, 10, 51)).isEqualTo(2);
    }

    @Test
    void aboveStrengthTimesTenReducesSpeedByTwentyFeet() {
        assertThat(EncumbranceRules.level(10, 100.5)).isEqualTo(EncumbranceRules.Level.HEAVILY_ENCUMBERED);
        assertThat(EncumbranceRules.level(10, 150)).isEqualTo(EncumbranceRules.Level.HEAVILY_ENCUMBERED);
        assertThat(EncumbranceRules.effectiveSpeed(6, 10, 101)).isEqualTo(2);
        assertThat(EncumbranceRules.speedPenaltySquares(6, 10, 101)).isEqualTo(4);
    }

    @Test
    void aboveStrengthTimesFifteenCannotMoveNormally() {
        assertThat(EncumbranceRules.level(10, 150.5)).isEqualTo(EncumbranceRules.Level.OVER_MAXIMUM);
        assertThat(EncumbranceRules.effectiveSpeed(6, 10, 151)).isZero();
        assertThat(EncumbranceRules.speedPenaltySquares(6, 10, 151)).isEqualTo(6);
    }

    @Test
    void penaltiesNeverProduceNegativeOrHigherSpeeds() {
        assertThat(EncumbranceRules.effectiveSpeed(2, 10, 101)).isZero();
        assertThat(EncumbranceRules.effectiveSpeed(-3, 10, 0)).isZero();
        assertThat(EncumbranceRules.effectiveSpeed(6, 0, 1)).isZero();
    }

    @Test
    void derivesTheLevelFromAPlayerCharacterSheet() {
        PlayerCharacter character = new PlayerCharacter();
        character.setStats(new Stats(10, 10, 10, 10, 10, 10));
        character.setSpeed(6);
        character.setInventory(java.util.List.of(InventoryItem.of("Lastre", "Peso de prueba", 120)));

        assertThat(character.encumbranceLevel()).isEqualTo(EncumbranceRules.Level.HEAVILY_ENCUMBERED);
        assertThat(character.effectiveSpeed()).isEqualTo(2);
        assertThat(character.getEffectiveSpeed()).isEqualTo(2);
        assertThat(character.getEncumbranceLevel()).isEqualTo("HEAVILY_ENCUMBERED");
    }
}
