/// <reference types="jest" />
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useCameraPermission } from 'react-native-vision-camera';

import { ReceiptScannerModal } from '@/features/receipts/components/ReceiptScannerModal';
import { ReceiptViewerSheet } from '@/features/receipts/components/ReceiptViewerSheet';
import type { ReceiptRow } from '@/db/schema';

describe('Receipt UI components', () => {
  // covers: AC-1, AC-9
  it('renders OS Settings card when camera permission is denied in ReceiptScannerModal', async () => {
    (useCameraPermission as jest.Mock).mockReturnValue({
      hasPermission: false,
      requestPermission: jest.fn(async () => false),
    });

    const { findByText } = await render(
      <ReceiptScannerModal
        visible
        launchSource="quick_add"
        householdCurrency="USD"
        expenseCategories={['Groceries']}
        isOnline
        getIdToken={jest.fn(async () => 'token')}
        onClose={jest.fn()}
        onComplete={jest.fn()}
      />,
    );

    expect(await findByText('Camera permission needed')).toBeTruthy();
    expect(await findByText('Open Settings')).toBeTruthy();
  });

  // covers: AC-8
  it('renders receipt paper card and device-only notice when local photo is absent on ReceiptViewerSheet', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: false });

    const receipt: ReceiptRow = {
      id: 'rcpt-1',
      householdId: 'hh-1',
      transactionId: 'tx-1',
      merchant: 'Green Grocers',
      purchasedAtMs: new Date(2026, 11, 14, 12, 0, 0).getTime(),
      currencyCode: 'EUR',
      totalCents: 1450,
      taxCents: 150,
      lineItemsJson: JSON.stringify([
        { description: 'Apples', quantity: 2, unitPriceCents: 650, totalCents: 1300 },
      ]),
      storagePath: null,
      localImageUri: null,
      ocrRawText: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      deletedAtMs: null,
    };

    const { getByText, findByText } = await render(<ReceiptViewerSheet receipt={receipt} />);

    expect(getByText('Green Grocers')).toBeTruthy();
    expect(getByText(/2x Apples/)).toBeTruthy();
    expect(getByText(/TOTAL \(EUR\)/)).toBeTruthy();
    expect(await findByText('Photo stored on scanning device only')).toBeTruthy();
  });

  // covers: AC-8
  it('renders local receipt photo thumbnail and opens full-screen modal when file exists', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: true });

    const receipt: ReceiptRow = {
      id: 'rcpt-2',
      householdId: 'hh-1',
      transactionId: 'tx-2',
      merchant: 'Local Bakery',
      purchasedAtMs: null,
      currencyCode: 'USD',
      totalCents: 650,
      taxCents: null,
      lineItemsJson: '[]',
      storagePath: null,
      localImageUri: 'receipts/rcpt-2.jpg',
      ocrRawText: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      deletedAtMs: null,
    };

    const { findByLabelText } = await render(<ReceiptViewerSheet receipt={receipt} />);
    const thumbBtn = await findByLabelText('Open full screen receipt photo');
    fireEvent.press(thumbBtn);

    await waitFor(async () => {
      expect(await findByLabelText('Close full screen receipt photo')).toBeTruthy();
    });
  });
});
