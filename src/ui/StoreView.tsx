// StoreView - displays trip items grouped by store section
// Composes useTrip hook with groupBySection pure function

import React, { useState, useCallback, useMemo } from 'react';
import { Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useTrip } from '../hooks/useTrip';
import { useAreas } from '../hooks/useAreas';
import { useSectionOrder } from '../hooks/useSectionOrder';
import { useServices } from './ServiceProvider';
import {
  groupBySection,
  isNeeded,
  isOnShoppingList,
} from '../domain/item-grouping';
import {
  sortByCustomOrder,
  appendNewSections,
} from '../domain/section-ordering';
import { CompleteTripResult } from '../domain/trip';
import {
  HouseArea,
  LibraryItem,
  AddOneOffRequest,
  AddTripItemRequest,
  StoreLocation,
  TripItem,
} from '../domain/types';
import { AisleSection } from './AisleSection';
import { TripSummaryView } from './TripSummaryView';
import { QuickAdd } from './QuickAdd';
import { MetadataBottomSheet } from './MetadataBottomSheet';
import { useStaples } from '../hooks/useStaples';
import { theme } from './theme';
import { surfaces } from './surfaces';

export const StoreView = (): React.JSX.Element => {
  const {
    items,
    addItem,
    togglePutInCart,
    setDecision,
    addStapleAsNeeded,
    syncStapleUpdate,
    moveToStoreSection,
  } = useTrip();
  const { tripService, stapleLibrary } = useServices();
  const { areas } = useAreas();
  const { order: sectionOrder } = useSectionOrder();
  const [tripResult, setTripResult] = useState<CompleteTripResult | null>(null);
  const [showSummary, setShowSummary] = useState(true);
  const [metadataSheetVisible, setMetadataSheetVisible] = useState(false);
  const [metadataSheetItemName, setMetadataSheetItemName] = useState('');
  const [editStapleId, setEditStapleId] = useState<string | null>(null);
  // The trip item id of a one-off being edited (#129).
  const [editOneOffItemId, setEditOneOffItemId] = useState<string | null>(null);
  const [editInitialValues, setEditInitialValues] = useState<{
    houseArea: HouseArea;
    section: string;
    aisleNumber: number | null;
  } | null>(null);
  // Subscribe to staple-library mutations so existingSections re-derives when
  // a staple introducing a new section is added/edited while StoreView is
  // mounted. Mirrors SectionOrderSettingsScreen's reactive pattern.
  const staples = useStaples(stapleLibrary);

  const existingSections = useMemo(
    () => [...new Set(staples.map((s) => s.storeLocation.section))],
    [staples],
  );

  const handleFinishTrip = (): void => {
    const result = tripService.complete();
    setTripResult(result);
    setShowSummary(true);
  };

  const handleSwitchToStoreView = (): void => {
    setShowSummary(false);
  };

  const handleOpenMetadataSheet = useCallback((name: string) => {
    setMetadataSheetItemName(name);
    setMetadataSheetVisible(true);
  }, []);

  const handleEditOneOff = useCallback((item: TripItem) => {
    setEditOneOffItemId(item.id);
    setEditInitialValues({
      houseArea: item.houseArea,
      section: item.storeLocation.section,
      aisleNumber: item.storeLocation.aisleNumber,
    });
    setMetadataSheetItemName(item.name);
    setMetadataSheetVisible(true);
  }, []);

  const handleEditItem = useCallback(
    (item: TripItem) => {
      if (item.itemType === 'one-off') {
        handleEditOneOff(item);
        return;
      }
      const staple = stapleLibrary
        .listAll()
        .find(
          (s) =>
            s.type === 'staple' &&
            s.name === item.name &&
            s.houseArea === item.houseArea,
        );
      if (!staple) return;
      setEditStapleId(staple.id);
      setEditInitialValues({
        houseArea: staple.houseArea,
        section: staple.storeLocation.section,
        aisleNumber: staple.storeLocation.aisleNumber,
      });
      setMetadataSheetItemName(staple.name);
      setMetadataSheetVisible(true);
    },
    [stapleLibrary, handleEditOneOff],
  );

  const handleDismissMetadataSheet = useCallback(() => {
    setMetadataSheetVisible(false);
    setMetadataSheetItemName('');
    setEditStapleId(null);
    setEditOneOffItemId(null);
    setEditInitialValues(null);
  }, []);

  const handleSubmitOneOff = useCallback(
    (request: AddOneOffRequest): void => {
      stapleLibrary.addOneOff(request);
    },
    [stapleLibrary],
  );

  const handleSubmitTripItem = useCallback(
    (request: AddTripItemRequest): void => {
      addItem(request);
    },
    [addItem],
  );

  const handleSaveEdit = useCallback(
    (
      stapleId: string,
      changes: {
        houseArea?: HouseArea;
        storeLocation?: { section: string; aisleNumber: number | null };
      },
    ) => {
      stapleLibrary.updateStaple(stapleId, changes);
      syncStapleUpdate(stapleId, changes);
    },
    [stapleLibrary, syncStapleUpdate],
  );

  // The trip row moves, and so does the library one-off it was added with, so
  // the next quick-add of it lands in the fixed section (#129).
  const handleSaveOneOffEdit = useCallback(
    (storeLocation: StoreLocation) => {
      if (editOneOffItemId === null) return;
      const tripItem = items.find((item) => item.id === editOneOffItemId);
      // Linked by id when added from a suggestion; by name (unique among
      // library one-offs) when added through the add sheet.
      const libraryOneOffs = stapleLibrary
        .listAll()
        .filter((entry) => entry.type === 'one-off');
      const libraryOneOff =
        libraryOneOffs.find((entry) => entry.id === tripItem?.stapleId) ??
        libraryOneOffs.find((entry) => entry.name === tripItem?.name);
      if (libraryOneOff) {
        stapleLibrary.updateStaple(libraryOneOff.id, { storeLocation });
      }
      moveToStoreSection(editOneOffItemId, storeLocation);
    },
    [editOneOffItemId, items, stapleLibrary, moveToStoreSection],
  );

  const handleSelectSuggestion = useCallback(
    (staple: LibraryItem): void => {
      const isOneOff = staple.type === 'one-off';
      const existing = isOneOff
        ? items.find(
            (item) => item.name === staple.name && item.itemType === 'one-off',
          )
        : items.find(
            (item) =>
              item.name === staple.name && item.houseArea === staple.houseArea,
          );
      if (existing && !isNeeded(existing)) {
        setDecision(existing.id, 'needed');
      } else if (!existing) {
        const houseArea =
          isOneOff && !staple.houseArea ? 'Kitchen Cabinets' : staple.houseArea;
        addItem({
          name: staple.name,
          houseArea,
          storeLocation: staple.storeLocation,
          itemType: isOneOff ? 'one-off' : 'staple',
          source: 'quick-add',
          stapleId: staple.id,
        });
      }
    },
    [items, addItem, setDecision],
  );

  if (tripResult !== null && showSummary) {
    return (
      <TripSummaryView
        result={tripResult}
        onSwitchToStoreView={handleSwitchToStoreView}
      />
    );
  }

  const listedItems = items.filter(isOnShoppingList);
  const groups = groupBySection(listedItems);
  const knownSectionNames = groups.map((group) => group.section);
  const effectiveOrder =
    sectionOrder !== null
      ? appendNewSections(sectionOrder, knownSectionNames)
      : null;
  const sectionGroups = sortByCustomOrder(groups, effectiveOrder);

  return (
    <ScrollView
      testID="store-scroll"
      style={styles.scrollView}
      contentContainerStyle={styles.contentContainer}
    >
      <QuickAdd
        onAddItem={addItem}
        onSearch={stapleLibrary.search}
        onSelectSuggestion={handleSelectSuggestion}
        onOpenMetadataSheet={handleOpenMetadataSheet}
      />
      {sectionGroups.map((sectionGroup) => (
        <AisleSection
          key={sectionGroup.section}
          sectionGroup={sectionGroup}
          onItemPress={togglePutInCart}
          onItemLongPress={handleEditItem}
        />
      ))}
      <Pressable style={styles.finishButton} onPress={handleFinishTrip}>
        <Text style={styles.finishButtonText}>Finish Trip</Text>
      </Pressable>
      <MetadataBottomSheet
        visible={metadataSheetVisible}
        itemName={metadataSheetItemName}
        mode={editStapleId || editOneOffItemId ? 'edit' : 'add'}
        editStapleId={editStapleId}
        editKind={editOneOffItemId ? 'one-off' : 'staple'}
        initialValues={editInitialValues}
        defaultItemType="One-off"
        defaultArea={null}
        areas={areas as HouseArea[]}
        existingSections={existingSections}
        onDismiss={handleDismissMetadataSheet}
        onSubmitStaple={addStapleAsNeeded}
        onSubmitOneOff={handleSubmitOneOff}
        onSubmitTripItem={handleSubmitTripItem}
        onSaveEdit={handleSaveEdit}
        onSaveOneOffEdit={handleSaveOneOffEdit}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    padding: theme.space.lg,
  },
  finishButton: {
    ...surfaces.darkButton,
    paddingVertical: 14,
    paddingHorizontal: theme.space.xl,
    alignItems: 'center',
    marginTop: theme.space.lg,
  },
  finishButtonText: {
    color: theme.color.inverseText,
    fontSize: theme.font.size.md,
    fontWeight: theme.font.weight.bold,
  },
});
