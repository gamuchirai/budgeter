import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';

import { AppText, Badge, Button, Card, Icon } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { createLogger } from '@/lib/logger';
import { colors, radii, spacing } from '@/theme/tokens';
import type {
  ParsedReceiptDto,
  ReceiptLineItemDto,
  ReceiptParseMeta,
} from '@/types/receipt';
import {
  deleteReceiptFile,
  resolveReceiptFileUri,
  saveDraftReceiptImage,
} from '../files';
import { parseRedactedReceipt, runReceiptOcr } from '../parser-client';
import { ReceiptLineItemsEditor } from './ReceiptLineItemsEditor';

const log = createLogger('receipts');

export type ReceiptScanPhase =
  | 'viewfinder_ready'
  | 'permission_denied'
  | 'normalizing_image'
  | 'running_ocr'
  | 'ocr_empty_warning'
  | 'parsing_remote'
  | 'review';

export interface ReceiptScanCompletion {
  readonly draftRelativeUri: string;
  readonly parsed: ParsedReceiptDto;
  readonly parseMeta: ReceiptParseMeta;
  readonly lineItemsTruncated: boolean;
  readonly fallbackNotice: string | null;
  readonly isManualEmpty: boolean;
}

export interface ReceiptScannerModalProps {
  readonly visible: boolean;
  readonly launchSource: 'quick_add' | 'detail';
  readonly householdCurrency: string;
  readonly expenseCategories: readonly string[];
  readonly isOnline: boolean;
  readonly getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  readonly onClose: () => void;
  readonly onComplete: (result: ReceiptScanCompletion) => Promise<void> | void;
}

/**
 * Full-screen receipt camera viewfinder & photo library scanner supporting
 * offline ML Kit OCR, PII redaction, Gemini proxy parsing, and inline review.
 */
export function ReceiptScannerModal({
  visible,
  launchSource,
  householdCurrency,
  expenseCategories,
  isOnline,
  getIdToken,
  onClose,
  onComplete,
}: ReceiptScannerModalProps) {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<Camera | null>(null);
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();

  const [phase, setPhase] = useState<ReceiptScanPhase>('viewfinder_ready');
  const [libraryPermissionDenied, setLibraryPermissionDenied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [draftRelativeUri, setDraftRelativeUri] = useState<string | null>(null);
  const [reviewData, setReviewData] = useState<ReceiptScanCompletion | null>(null);
  const [reviewMerchant, setReviewMerchant] = useState('');
  const [reviewLineItems, setReviewLineItems] = useState<ReceiptLineItemDto[]>([]);
  const [savingReview, setSavingReview] = useState(false);

  const attemptIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const draftUriRef = useRef<string | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);

  const cleanupInFlightAndDraft = useCallback(async (deleteDraft: boolean) => {
    attemptIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (deleteDraft && draftUriRef.current) {
      const toDelete = draftUriRef.current;
      draftUriRef.current = null;
      setDraftRelativeUri(null);
      await deleteReceiptFile(toDelete);
    }
  }, []);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    setPhase(hasPermission ? 'viewfinder_ready' : 'permission_denied');
    setErrorMessage(null);
    setLibraryPermissionDenied(false);
    if (!visible) {
      setReviewData(null);
      setSavingReview(false);
    }
  }

  useEffect(() => {
    if (!visible) {
      void cleanupInFlightAndDraft(true);
      return;
    }

    let active = true;
    if (!hasPermission) {
      void requestPermission().then((granted) => {
        if (!active) return;
        setPhase(granted ? 'viewfinder_ready' : 'permission_denied');
      });
    }

    return () => {
      active = false;
    };
  }, [visible, hasPermission, requestPermission, cleanupInFlightAndDraft]);

  const handleClose = useCallback(() => {
    void cleanupInFlightAndDraft(true);
    onClose();
  }, [cleanupInFlightAndDraft, onClose]);

  const handleRetake = useCallback(() => {
    void cleanupInFlightAndDraft(true);
    setErrorMessage(null);
    setReviewData(null);
    setPhase(hasPermission ? 'viewfinder_ready' : 'permission_denied');
  }, [cleanupInFlightAndDraft, hasPermission]);

  const processSelectedImage = useCallback(
    async (rawUri: string) => {
      await cleanupInFlightAndDraft(true);
      const currentAttemptId = attemptIdRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setErrorMessage(null);
      setPhase('normalizing_image');

      const savedDraft = await saveDraftReceiptImage(rawUri);
      if (attemptIdRef.current !== currentAttemptId) {
        if (savedDraft.ok) {
          void deleteReceiptFile(savedDraft.value);
        }
        return;
      }

      if (!savedDraft.ok) {
        setErrorMessage(savedDraft.error.message);
        setPhase(hasPermission ? 'viewfinder_ready' : 'permission_denied');
        return;
      }

      const nextDraftUri = savedDraft.value;
      draftUriRef.current = nextDraftUri;
      setDraftRelativeUri(nextDraftUri);
      setPhase('running_ocr');

      const resolvedPath = resolveReceiptFileUri(nextDraftUri);
      if (!resolvedPath) {
        setErrorMessage('Could not resolve saved receipt photo.');
        setPhase('viewfinder_ready');
        return;
      }

      let ocrResult;
      try {
        ocrResult = await runReceiptOcr(resolvedPath);
      } catch (ocrErr) {
        log.warn('On-device OCR failed', {
          message: ocrErr instanceof Error ? ocrErr.message : 'unknown',
        });
        ocrResult = {
          clusteredText: '',
          redactedText: '',
          redactionCount: 0,
          hasText: false,
        };
      }

      if (attemptIdRef.current !== currentAttemptId) {
        return;
      }

      if (!ocrResult.hasText) {
        setPhase('ocr_empty_warning');
        return;
      }

      setPhase('parsing_remote');

      try {
        const parseResult = await parseRedactedReceipt({
          redactedText: ocrResult.redactedText,
          householdCurrency,
          expenseCategories,
          isOnline,
          getIdToken,
          signal: controller.signal,
        });

        if (attemptIdRef.current !== currentAttemptId) {
          return;
        }

        const completion: ReceiptScanCompletion = {
          draftRelativeUri: nextDraftUri,
          parsed: parseResult.parsed,
          parseMeta: parseResult.parseMeta,
          lineItemsTruncated: parseResult.lineItemsTruncated,
          fallbackNotice: parseResult.fallbackNotice,
          isManualEmpty: false,
        };

        if (launchSource === 'quick_add') {
          // Hand draft ownership to QuickAddSheet without deleting it.
          draftUriRef.current = null;
          setDraftRelativeUri(null);
          await onComplete(completion);
        } else {
          setReviewData(completion);
          setReviewMerchant(completion.parsed.merchant);
          setReviewLineItems(completion.parsed.lineItems);
          setPhase('review');
        }
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          (err as { name?: string }).name === 'AbortError'
        ) {
          return;
        }
        setErrorMessage('Could not parse receipt. Try again or continue manually.');
        setPhase('ocr_empty_warning');
      }
    },
    [
      cleanupInFlightAndDraft,
      hasPermission,
      householdCurrency,
      expenseCategories,
      isOnline,
      getIdToken,
      launchSource,
      onComplete,
    ],
  );

  const handleCapturePhoto = useCallback(async () => {
    if (!cameraRef.current || phase !== 'viewfinder_ready') {
      return;
    }
    try {
      const photo = await cameraRef.current.takePhoto();
      if (photo?.path) {
        await processSelectedImage(photo.path);
      }
    } catch {
      setErrorMessage('Failed to capture photo. Please try again.');
    }
  }, [phase, processSelectedImage]);

  const handlePickFromLibrary = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setLibraryPermissionDenied(true);
        return;
      }
      setLibraryPermissionDenied(false);
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) {
        return;
      }
      await processSelectedImage(picked.assets[0].uri);
    } catch {
      setErrorMessage('Could not open photo library.');
    }
  }, [processSelectedImage]);

  const handleContinueManually = useCallback(async () => {
    if (!draftRelativeUri) {
      return;
    }
    const completion: ReceiptScanCompletion = {
      draftRelativeUri,
      parsed: {
        merchant: 'Unknown merchant',
        purchasedAtIso: null,
        currencyCode: householdCurrency,
        totalCents: 0,
        taxCents: null,
        suggestedCategory: null,
        lineItems: [],
      },
      parseMeta: {
        parseSource: 'manual',
        modelUsed: null,
        fallbackUsed: false,
      },
      lineItemsTruncated: false,
      fallbackNotice: null,
      isManualEmpty: true,
    };

    if (launchSource === 'quick_add') {
      draftUriRef.current = null;
      setDraftRelativeUri(null);
      await onComplete(completion);
    } else {
      setReviewData(completion);
      setReviewMerchant(completion.parsed.merchant);
      setReviewLineItems([]);
      setPhase('review');
    }
  }, [draftRelativeUri, householdCurrency, launchSource, onComplete]);

  const handleConfirmDetailAttach = useCallback(async () => {
    if (!reviewData || savingReview) return;
    setSavingReview(true);
    try {
      const updatedCompletion: ReceiptScanCompletion = {
        ...reviewData,
        parsed: {
          ...reviewData.parsed,
          merchant: reviewMerchant.trim().slice(0, 120) || 'Unknown merchant',
          lineItems: reviewLineItems,
        },
      };
      draftUriRef.current = null;
      setDraftRelativeUri(null);
      await onComplete(updatedCompletion);
    } finally {
      setSavingReview(false);
    }
  }, [reviewData, savingReview, reviewMerchant, reviewLineItems, onComplete]);

  const isBusy =
    phase === 'normalizing_image' ||
    phase === 'running_ocr' ||
    phase === 'parsing_remote';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.cameraBackdrop,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.md,
          }}
        >
          <Pressable
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="Close receipt scanner"
            style={{
              minWidth: spacing.minTouch,
              minHeight: spacing.minTouch,
              borderRadius: radii.full,
              backgroundColor: colors.surfaceDarkTranslucent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" size={22} color={colors.textInverse} />
          </Pressable>

          <AppText variant="sectionHeading" style={{ color: colors.textInverse }}>
            Scan Receipt
          </AppText>

          <View style={{ width: spacing.minTouch }} />
        </View>

        {phase === 'review' && reviewData ? (
          <ScrollView
            style={{ flex: 1, backgroundColor: colors.bgCanvas }}
            contentContainerStyle={{
              padding: spacing.lg,
              gap: spacing.md,
              paddingBottom: spacing['2xl'],
            }}
          >
            {reviewData.fallbackNotice ? (
              <Card
                padding="default"
                style={{
                  backgroundColor: colors.badgeWarnBg,
                  borderColor: colors.badgeWarnBorder,
                  borderWidth: 1,
                }}
              >
                <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
                  {reviewData.fallbackNotice}
                </AppText>
              </Card>
            ) : null}

            {reviewData.parsed.totalCents <= 0 ? (
              <Card
                padding="default"
                style={{
                  backgroundColor: colors.badgeWarnBg,
                  borderColor: colors.badgeWarnBorder,
                  borderWidth: 1,
                  gap: spacing.sm,
                }}
              >
                <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
                  No total amount was detected. You can retake the photo or attach it manually.
                </AppText>
                <Button label="Retake photo" variant="secondary" onPress={handleRetake} />
              </Card>
            ) : null}

            <Card padding="default" style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText variant="caption" tone="secondary">
                  Merchant
                </AppText>
                <Badge
                  label={
                    reviewData.parseMeta.parseSource === 'gemini'
                      ? 'Auto-filled'
                      : 'Offline match'
                  }
                  tone={reviewData.parseMeta.parseSource === 'gemini' ? 'income' : 'neutral'}
                />
              </View>
              <TextInput
                value={reviewMerchant}
                onChangeText={setReviewMerchant}
                maxLength={120}
                placeholder="Merchant name"
                placeholderTextColor={colors.textSecondary}
                style={{
                  minHeight: spacing.minTouch,
                  borderWidth: 1,
                  borderColor: colors.borderSubtle,
                  borderRadius: radii.input,
                  paddingHorizontal: spacing.md,
                  color: colors.textPrimary,
                }}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText variant="meta" tone="secondary">
                  Extracted total ({reviewData.parsed.currencyCode})
                </AppText>
                <AppText variant="body" weight="bold" tabular>
                  {formatCurrencyCents(
                    reviewData.parsed.totalCents,
                    reviewData.parsed.currencyCode,
                  )}
                </AppText>
              </View>
            </Card>

            <Card padding="default" style={{ gap: spacing.sm }}>
              <AppText variant="caption" tone="secondary">
                Line items ({reviewLineItems.length})
              </AppText>
              <ReceiptLineItemsEditor
                items={reviewLineItems}
                currencyCode={reviewData.parsed.currencyCode}
                truncated={reviewData.lineItemsTruncated}
                onChangeItems={setReviewLineItems}
              />
            </Card>

            <View style={{ gap: spacing.sm }}>
              <Button
                label="Attach Receipt"
                variant="primary"
                loading={savingReview}
                onPress={handleConfirmDetailAttach}
              />
              <Button label="Retake" variant="secondary" onPress={handleRetake} />
            </View>
          </ScrollView>
        ) : (
          <View style={{ flex: 1, justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}>
            <View
              style={{
                flex: 1,
                borderRadius: radii.card,
                overflow: 'hidden',
                borderWidth: 2,
                borderColor: colors.ocrBounding,
                justifyContent: 'center',
                alignItems: 'center',
                marginVertical: spacing.md,
              }}
            >
              {phase === 'permission_denied' || !hasPermission ? (
                <Card
                  padding="default"
                  style={{
                    margin: spacing.lg,
                    gap: spacing.sm,
                    backgroundColor: colors.bgCard,
                  }}
                >
                  <AppText variant="sectionHeading">Camera permission needed</AppText>
                  <AppText variant="body" tone="secondary">
                    Allow Hearth to access your camera in Settings, or choose a receipt photo from your library below.
                  </AppText>
                  <Button
                    label="Open Settings"
                    variant="primary"
                    onPress={() => void Linking.openSettings()}
                  />
                </Card>
              ) : device ? (
                <Camera
                  ref={cameraRef}
                  style={{ position: 'absolute', inset: 0 }}
                  device={device}
                  isActive={visible && phase === 'viewfinder_ready'}
                  photo
                />
              ) : (
                <View style={{ padding: spacing.lg, alignItems: 'center', gap: spacing.sm }}>
                  <Icon name="camera" size={32} color={colors.textInverse} />
                  <AppText variant="body" style={{ color: colors.textInverse, textAlign: 'center' }}>
                    Camera unavailable on this device. Choose a photo from your library.
                  </AppText>
                </View>
              )}

              {phase === 'viewfinder_ready' ? (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: spacing.lg,
                    right: spacing.lg,
                    height: 2,
                    backgroundColor: colors.ocrScanline,
                    opacity: 0.85,
                  }}
                />
              ) : null}

              {isBusy ? (
                <View
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: colors.scrim,
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: spacing.sm,
                  }}
                >
                  <ActivityIndicator size="large" color={colors.ocrBounding} />
                  <AppText variant="body" weight="semibold" style={{ color: colors.textInverse }}>
                    {phase === 'normalizing_image'
                      ? 'Preparing photo…'
                      : phase === 'running_ocr'
                        ? 'Reading receipt text on device…'
                        : 'Extracting receipt details…'}
                  </AppText>
                </View>
              ) : null}

              {phase === 'ocr_empty_warning' ? (
                <Card
                  padding="default"
                  style={{
                    margin: spacing.lg,
                    gap: spacing.sm,
                    backgroundColor: colors.bgCard,
                  }}
                >
                  <AppText variant="sectionHeading">No text found on photo</AppText>
                  <AppText variant="body" tone="secondary">
                    We couldn’t read any text from this receipt. Retake a clearer photo or continue manually with the photo attached.
                  </AppText>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button label="Retake" variant="secondary" onPress={handleRetake} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        label="Continue manually"
                        variant="primary"
                        onPress={() => void handleContinueManually()}
                      />
                    </View>
                  </View>
                </Card>
              ) : null}
            </View>

            {errorMessage ? (
              <AppText
                variant="caption"
                style={{ color: colors.coral, textAlign: 'center', marginBottom: spacing.sm }}
              >
                {errorMessage}
              </AppText>
            ) : null}

            {libraryPermissionDenied ? (
              <Card padding="default" style={{ marginBottom: spacing.sm, gap: spacing.xs }}>
                <AppText variant="caption" tone="secondary">
                  Photo library permission was denied. Enable access in Settings to import a receipt.
                </AppText>
                <Button
                  label="Open Settings"
                  variant="secondary"
                  onPress={() => void Linking.openSettings()}
                />
              </Card>
            ) : null}

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.md,
              }}
            >
              <Pressable
                onPress={() => void handlePickFromLibrary()}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel="Choose receipt from photo library"
                style={{
                  minWidth: spacing.minTouch,
                  minHeight: spacing.minTouch,
                  paddingHorizontal: spacing.md,
                  borderRadius: radii.cta,
                  backgroundColor: colors.surfaceDarkTranslucent,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.xs,
                }}
              >
                <Icon name="image" size={18} color={colors.textInverse} />
                <AppText variant="caption" style={{ color: colors.textInverse }}>
                  Library
                </AppText>
              </Pressable>

              <Pressable
                onPress={() => void handleCapturePhoto()}
                disabled={isBusy || !hasPermission || !device || phase !== 'viewfinder_ready'}
                accessibilityRole="button"
                accessibilityLabel="Capture receipt photo"
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: radii.full,
                  borderWidth: 4,
                  borderColor: colors.textInverse,
                  backgroundColor: colors.brand,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity:
                    isBusy || !hasPermission || !device || phase !== 'viewfinder_ready'
                      ? 0.45
                      : 1,
                }}
              >
                <Icon name="camera" size={26} color={colors.textInverse} />
              </Pressable>

              <View style={{ width: 88 }} />
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}
