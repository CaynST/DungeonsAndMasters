package com.dndmasters.domain;

/**
 * SRD 5e variant encumbrance thresholds for a character sheet.
 *
 * <p>Carried weight is compared with the Strength score multiplied by 5, 10 and 15 pounds.
 * Encumbered creatures lose 10 ft of speed and heavily encumbered creatures lose 20 ft;
 * a creature over the maximum load cannot move normally. This engine expresses speed in
 * 5-ft grid squares, so the penalties are 2 and 4 squares and the over-maximum speed is 0.</p>
 *
 * <p>The class is deliberately pure and lives in {@code domain} so {@link PlayerCharacter}
 * can expose its own display values without a domain-to-engine dependency (ADR-017).</p>
 */
public final class EncumbranceRules {

    /** Weight in pounds per point of Strength at which speed starts to drop. */
    public static final int ENCUMBERED_MULTIPLIER = 5;
    /** Weight in pounds per point of Strength at which the heavier penalty applies. */
    public static final int HEAVILY_ENCUMBERED_MULTIPLIER = 10;
    /** Weight in pounds per point of Strength that can be carried at all. */
    public static final int MAXIMUM_MULTIPLIER = 15;

    /** 10 ft expressed in 5-ft grid squares. */
    public static final int ENCUMBERED_PENALTY_SQUARES = 2;
    /** 20 ft expressed in 5-ft grid squares. */
    public static final int HEAVILY_ENCUMBERED_PENALTY_SQUARES = 4;

    public enum Level {
        NORMAL,
        ENCUMBERED,
        HEAVILY_ENCUMBERED,
        OVER_MAXIMUM
    }

    private EncumbranceRules() {
    }

    /** Variant encumbrance band for a Strength score and a carried weight in pounds. */
    public static Level level(int strength, double carriedWeightPounds) {
        double weight = Math.max(0, carriedWeightPounds);
        int score = Math.max(0, strength);
        if (weight > threshold(score, MAXIMUM_MULTIPLIER)) {
            return Level.OVER_MAXIMUM;
        }
        if (weight > threshold(score, HEAVILY_ENCUMBERED_MULTIPLIER)) {
            return Level.HEAVILY_ENCUMBERED;
        }
        if (weight > threshold(score, ENCUMBERED_MULTIPLIER)) {
            return Level.ENCUMBERED;
        }
        return Level.NORMAL;
    }

    /** Encumbrance band for a character sheet; a missing sheet counts as unencumbered. */
    public static Level level(PlayerCharacter character) {
        if (character == null) {
            return Level.NORMAL;
        }
        return level(strengthOf(character), character.totalCarriedWeight());
    }

    /** Strength-based weight threshold in pounds (for example 15 × Strength for the maximum). */
    public static int threshold(int strength, int multiplier) {
        return Math.max(0, strength) * Math.max(0, multiplier);
    }

    /** Base walking speed reduced by the penalty of an encumbrance band, never below zero. */
    public static int effectiveSpeed(int baseSpeedSquares, Level level) {
        int base = Math.max(0, baseSpeedSquares);
        if (level == null || level == Level.NORMAL) {
            return base;
        }
        return switch (level) {
            case ENCUMBERED -> Math.max(0, base - ENCUMBERED_PENALTY_SQUARES);
            case HEAVILY_ENCUMBERED -> Math.max(0, base - HEAVILY_ENCUMBERED_PENALTY_SQUARES);
            case OVER_MAXIMUM -> 0;
            default -> base;
        };
    }

    public static int effectiveSpeed(int baseSpeedSquares, int strength, double carriedWeightPounds) {
        return effectiveSpeed(baseSpeedSquares, level(strength, carriedWeightPounds));
    }

    public static int effectiveSpeed(int baseSpeedSquares, PlayerCharacter character) {
        return effectiveSpeed(baseSpeedSquares, level(character));
    }

    /** Squares lost to encumbrance, capped at the base speed for an over-maximum load. */
    public static int speedPenaltySquares(int baseSpeedSquares, Level level) {
        return Math.max(0, baseSpeedSquares) - effectiveSpeed(baseSpeedSquares, level);
    }

    public static int speedPenaltySquares(int baseSpeedSquares, int strength, double carriedWeightPounds) {
        return speedPenaltySquares(baseSpeedSquares, level(strength, carriedWeightPounds));
    }

    public static int speedPenaltySquares(int baseSpeedSquares, PlayerCharacter character) {
        return speedPenaltySquares(baseSpeedSquares, level(character));
    }

    private static int strengthOf(PlayerCharacter character) {
        return character.getStats() == null ? 0 : character.getStats().strength();
    }
}
