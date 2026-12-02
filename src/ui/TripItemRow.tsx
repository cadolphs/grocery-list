// TripItemRow - renders a single trip item
// Pure presentational component

import React from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { SweepDecision, TripItem } from '../domain/types';
import { ViewMode } from '../hooks/useViewMode';
import { useIsWeb } from '../hooks/useIsWeb';
import { theme } from './theme';
import { SweepRowSwipe } from './SweepRowSwipe';
import { isNeeded } from '../domain/item-grouping';

const CHECKMARK = '\u2713';

type TripItemRowProps = {
  readonly item: TripItem;
  readonly mode: ViewMode;
  readonly onPress?: () => void;
  readonly onLongPress?: (name: string, area: string) => void;
  // Sweep rows only (#93): web shows ✓ / ✗ buttons that set the decision.
  readonly onSetDecision?: (itemId: string, decision: SweepDecision) => void;
  // Sweep rows only (#94): on iOS / Android a swipe right / left steps the
  // decision one position toward Needed / Not needed.
  readonly onStepTowardNeeded?: (itemId: string) => void;
  readonly onStepTowardNotNeeded?: (itemId: string) => void;
};

// A staple on the Home sweep shows its decision: Undecided, Needed or
// Not needed (ADR-013). Each state has its own look and test ID.
const sweepRowStyle = {
  undecided: 'rowUndecided',
  needed: 'rowNeeded',
  'not-needed': 'rowNotNeeded',
} as const satisfies Record<SweepDecision, string>;

// The name's look on Home follows the decision too. Only Not needed is struck
// through. A one-off is always Needed (ADR-013).
const homeTextStyle = {
  undecided: 'undecidedText',
  needed: 'neededText',
  'not-needed': 'notNeededText',
} as const satisfies Record<SweepDecision, string>;

export const TripItemRow = ({
  item,
  mode,
  onPress,
  onLongPress,
  onSetDecision,
  onStepTowardNeeded,
  onStepTowardNotNeeded,
}: TripItemRowProps): React.JSX.Element => {
  const isWeb = useIsWeb();
  const isSweepRow = mode === 'home' && item.itemType === 'staple';

  // A staple is editable on Home and in the store; a one-off only in the
  // store, where its section can be fixed mid-trip (#129).
  const canEdit =
    !!onLongPress && (item.itemType === 'staple' || mode === 'store');

  const handleLongPress = (): void => {
    if (canEdit && onLongPress) {
      onLongPress(item.name, item.houseArea);
    }
  };

  const handleEditPress = (): void => {
    if (onLongPress) {
      onLongPress(item.name, item.houseArea);
    }
  };

  const handlePress = (): void => {
    if (onPress) {
      onPress();
    }
  };

  // #128: every store row carries a checkbox, so an item in cart is obvious at
  // arm's length even when the native strikethrough fails to render.
  const isStoreRow = mode === 'store';
  const showsInCart = isStoreRow && item.inCart;

  const row = (
    <View
      style={[styles.row, isSweepRow && styles[sweepRowStyle[item.decision]]]}
      testID={
        isSweepRow ? `sweep-row-${item.decision}-${item.name}` : undefined
      }
    >
      <Pressable
        style={[styles.itemPressable, isStoreRow && styles.storePressable]}
        onPress={handlePress}
        onLongPress={handleLongPress}
        testID={item.inCart ? `checked-${item.name}` : undefined}
        {...(isStoreRow && {
          // aria-* props, not accessibilityState: react-native-web drops
          // accessibilityState.checked, so web would announce no state.
          role: 'checkbox' as const,
          'aria-label': item.name,
          'aria-checked': showsInCart,
        })}
      >
        {isStoreRow && (
          <View
            style={[styles.checkbox, showsInCart && styles.checkboxInCart]}
            testID={`checkbox-${item.name}`}
          >
            {showsInCart && <Text style={styles.checkmark}>{CHECKMARK}</Text>}
          </View>
        )}
        <Text
          style={[
            styles.itemName,
            showsInCart && styles.inCartText,
            mode === 'home' && styles[homeTextStyle[item.decision]],
          ]}
        >
          {item.name}
        </Text>
      </Pressable>
      {isWeb && isSweepRow && onSetDecision && (
        <>
          <Pressable
            style={[
              styles.decisionButton,
              isNeeded(item) && styles.decisionButtonOn,
            ]}
            onPress={() => onSetDecision(item.id, 'needed')}
            testID={`mark-needed-${item.name}`}
            accessibilityLabel={`Mark ${item.name} needed`}
            aria-selected={isNeeded(item)}
          >
            <Text style={styles.decisionIcon}>{CHECKMARK}</Text>
          </Pressable>
          <Pressable
            style={[
              styles.decisionButton,
              item.decision === 'not-needed' && styles.decisionButtonOn,
            ]}
            onPress={() => onSetDecision(item.id, 'not-needed')}
            testID={`mark-not-needed-${item.name}`}
            accessibilityLabel={`Mark ${item.name} not needed`}
            aria-selected={item.decision === 'not-needed'}
          >
            <Text style={styles.decisionIcon}>{'\u2717'}</Text>
          </Pressable>
        </>
      )}
      {isWeb && canEdit && (
        <Pressable
          style={styles.editButton}
          onPress={handleEditPress}
          testID={`edit-button-${item.name}`}
          accessibilityLabel={`Edit ${item.name}`}
        >
          <Text style={styles.editIcon}>{'\u270E'}</Text>
        </Pressable>
      )}
    </View>
  );

  if (isSweepRow && onStepTowardNeeded && onStepTowardNotNeeded) {
    return (
      <SweepRowSwipe
        onSwipeRight={() => onStepTowardNeeded(item.id)}
        onSwipeLeft={() => onStepTowardNotNeeded(item.id)}
      >
        {row}
      </SweepRowSwipe>
    );
  }
  return row;
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: theme.target.min,
  },
  // Undecided is still to look at: highlighted. Needed carries an ink bar.
  // Not needed is plain, its name struck through (notNeededText).
  rowUndecided: {
    backgroundColor: theme.color.accentSoft,
    paddingLeft: theme.space.md,
  },
  rowNeeded: {
    borderLeftWidth: theme.space.xs,
    borderLeftColor: theme.color.border,
    paddingLeft: theme.space.sm,
  },
  rowNotNeeded: {
    paddingLeft: theme.space.md,
  },
  undecidedText: {
    color: theme.color.text,
  },
  decisionButton: {
    minHeight: theme.target.min,
    minWidth: theme.target.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  decisionButtonOn: {
    backgroundColor: theme.color.accent,
  },
  decisionIcon: {
    fontSize: theme.font.size.lg,
    fontWeight: theme.font.weight.bold,
    color: theme.color.text,
  },
  itemPressable: {
    flex: 1,
    justifyContent: 'center',
    minHeight: theme.target.min,
  },
  storePressable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  // Empty box when not in cart; solid ink with a white tick when in cart.
  checkbox: {
    width: theme.space.xl,
    height: theme.space.xl,
    marginRight: theme.space.sm,
    borderWidth: theme.border.width,
    borderColor: theme.color.border,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.color.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxInCart: {
    backgroundColor: theme.color.inverse,
    borderColor: theme.color.inverse,
  },
  checkmark: {
    fontSize: theme.font.size.sm,
    fontWeight: theme.font.weight.bold,
    color: theme.color.inverseText,
  },
  itemName: {
    fontSize: theme.font.size.md,
    color: theme.color.text,
  },
  inCartText: {
    textDecorationLine: 'line-through',
    color: theme.color.textDone,
  },
  neededText: {
    color: theme.color.text,
  },
  notNeededText: {
    color: theme.color.textDone,
    textDecorationLine: 'line-through',
  },
  editButton: {
    minHeight: theme.target.min,
    minWidth: theme.target.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editIcon: {
    fontSize: theme.font.size.lg,
    color: theme.color.textMuted,
  },
});
