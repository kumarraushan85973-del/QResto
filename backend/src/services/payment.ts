import crypto from 'crypto';
import QRCode from 'qrcode';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';

export const ALL_PAYMENT_METHODS = [
  'GPAY',
  'PAYTM',
  'PHONEPE',
  'UPI',
  'CARD',
  'RAZORPAY',
  'CASH',
] as const;

export type PaymentMethod = (typeof ALL_PAYMENT_METHODS)[number];

export interface RazorpayOrderResult {
  razorpayOrderId: string;
  keyId: string;
  amountPaise: number;
  currency: string;
  mode: 'live' | 'demo';
  paymentMethod: PaymentMethod;
  upiId?: string;
  upiIntentUrl?: string;
  upiQrDataUrl?: string;
}

const DEMO_SECRET = 'smartserve_demo_razorpay_secret';

function timingSafeHexEqual(expectedHex: string, actualValue: string): boolean {
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const actualBuf = Buffer.from(actualValue, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  keyId?: string;
  keySecret?: string;
  paymentMethod?: PaymentMethod;
  upiId?: string;
  merchantName?: string;
}): Promise<RazorpayOrderResult> {
  const keyId = params.keyId || env.RAZORPAY_KEY_ID;
  const keySecret = params.keySecret || env.RAZORPAY_KEY_SECRET;
  const amountPaise = Math.round(params.amountInr * 100);
  const method: PaymentMethod = params.paymentMethod || 'RAZORPAY';

  const effectiveUpiId = (params.upiId || 'smartserve.ai@okaxis').trim();
  const merchantName = (params.merchantName || 'SmartServe AI').trim();
  const isUpiApp = ['GPAY', 'PAYTM', 'PHONEPE', 'UPI'].includes(method);
  let upiIntentUrl: string | undefined;
  let upiQrDataUrl: string | undefined;

  if (isUpiApp) {
    const queryParts = [
      `pa=${encodeURIComponent(effectiveUpiId)}`,
      `pn=${encodeURIComponent(merchantName)}`,
      `tr=${encodeURIComponent(params.receipt)}`,
      `tn=${encodeURIComponent(`Order ${params.receipt}`)}`,
      `am=${params.amountInr.toFixed(2)}`,
      'cu=INR',
    ];
    upiIntentUrl = `upi://pay?${queryParts.join('&')}`;
    upiQrDataUrl = await QRCode.toDataURL(upiIntentUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  }

  if (keyId && keySecret && !keyId.includes('demo')) {
    const instance = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const rpOrder = await instance.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: params.receipt,
    });
    return {
      razorpayOrderId: rpOrder.id,
      keyId,
      amountPaise,
      currency: 'INR',
      mode: 'live',
      paymentMethod: method,
      upiId: isUpiApp ? effectiveUpiId : undefined,
      upiIntentUrl,
      upiQrDataUrl,
    };
  }

  return {
    razorpayOrderId: `order_demo_${crypto.randomBytes(6).toString('hex')}`,
    keyId: keyId || 'rzp_test_smartserve_demo',
    amountPaise,
    currency: 'INR',
    mode: 'demo',
    paymentMethod: method,
    upiId: isUpiApp ? effectiveUpiId : undefined,
    upiIntentUrl,
    upiQrDataUrl,
  };
}

export function verifyRazorpaySignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  keySecret?: string;
}): boolean {
  const configuredSecret = (params.keySecret || env.RAZORPAY_KEY_SECRET || '').trim();

  if (params.razorpayOrderId.startsWith('order_demo_') && !configuredSecret) {
    const expectedDemo = crypto
      .createHmac('sha256', DEMO_SECRET)
      .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
      .digest('hex');
    if (timingSafeHexEqual(expectedDemo, params.razorpaySignature)) return true;
    // Allow interactive demo checkout confirmation only when live Razorpay secret is not configured
    return params.razorpaySignature === 'DEMO_VERIFIED_SIGNATURE';
  }

  if (!configuredSecret) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', configuredSecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');
  return timingSafeHexEqual(expected, params.razorpaySignature);
}
