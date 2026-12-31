import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { Order, OrderItem } from '@luxora/database';
import { BRAND } from '@luxora/shared-types';
import PDFDocument from 'pdfkit';
import { conflict, notFound } from '../common/errors.js';
import { formatInr, ZERO, type Dec } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { ENV, type Env } from '../config/env.js';
import { addressLine } from './order-mailer.js';

const ASSETS = path.resolve(import.meta.dirname, '../../assets');
const INK = '#171326';
const MUTED = '#6b667a';
/** Columns line up, so every amount shows two decimals. */
const amount = (value: Dec) => Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

@Injectable()
export class InvoiceService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
  ) {}

  /** `userId` limits a customer to their own orders. Staff pass null. */
  async forOrder(id: string, userId: string | null): Promise<{ number: string; pdf: Promise<Buffer> }> {
    const order = await this.prisma.order.findFirst({ where: { id, ...(userId && { userId }) }, include: { items: { orderBy: { id: 'asc' } } } });
    if (!order) throw notFound('Order');
    if (!order.confirmedAt) throw conflict('NO_INVOICE', 'The invoice is ready once the order is confirmed');
    return { number: order.number, pdf: this.draw(order) };
  }

  private draw(order: Order & { items: OrderItem[] }): Promise<Buffer> {
    const gstin = this.env.SELLER_GSTIN;
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${gstin ? 'Tax invoice' : 'Receipt'} ${order.number}`, Author: BRAND.name } });
    const chunks: Buffer[] = [];
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    doc.registerFont('regular', path.join(ASSETS, 'fonts/Manrope_400Regular.ttf')).registerFont('bold', path.join(ASSETS, 'fonts/Manrope_600SemiBold.ttf'));
    const left = 48;
    const right = 547;
    const line = (y: number) => doc.moveTo(left, y).lineTo(right, y).lineWidth(0.7).strokeColor('#ddd8ea').stroke();
    const text = (value: string, x: number, y: number, opts: PDFKit.Mixins.TextOptions = {}, font = 'regular', size = 9, color = INK) =>
      doc.font(font).fontSize(size).fillColor(color).text(value, x, y, opts);

    // The logo is light on dark, so it keeps its own dark background on white paper.
    doc.save().roundedRect(left, 44, 116, 56, 7).clip().image(path.join(ASSETS, 'logo.png'), left, 44, { width: 116 }).restore();
    text(gstin ? 'Tax invoice' : 'Receipt', left, 48, { width: right - left, align: 'right' }, 'bold', 14);
    text(this.env.SELLER_NAME, left, 114, {}, 'bold', 10);
    text(`${this.env.SELLER_ADDRESS}${gstin ? `\nGSTIN ${gstin}` : ''}\n${this.env.SUPPORT_EMAIL}`, left, 129, { width: 300 }, 'regular', 9, MUTED);
    const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
    text(`Order ${order.number}\nPlaced ${date.format(order.createdAt)}\nInvoice date ${date.format(order.confirmedAt!)}`, 320, 78, { width: right - 320, align: 'right' }, 'regular', 9, MUTED);

    line(190);
    text('Billed and delivered to', left, 202, {}, 'bold', 9, MUTED);
    text(order.customerName, left, 218, {}, 'bold', 10);
    text(`${addressLine(order.shippingAddress)}\n${order.customerPhone}  ${order.customerEmail}`, left, 233, { width: 320 });
    text('Payment', 400, 202, { width: right - 400, align: 'right' }, 'bold', 9, MUTED);
    text(order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Paid online', 400, 218, { width: right - 400, align: 'right' }, 'bold', 10);

    const cols = { item: left, hsn: 290, qty: 345, rate: 368, tax: 430, total: 476 };
    let y = 286;
    const head = () => {
      line(y);
      y += 8;
      text('Item', cols.item, y, {}, 'bold', 8.5, MUTED);
      text('HSN', cols.hsn, y, {}, 'bold', 8.5, MUTED);
      text('Qty', cols.qty, y, { width: 22, align: 'right' }, 'bold', 8.5, MUTED);
      text('Price', cols.rate, y, { width: 60, align: 'right' }, 'bold', 8.5, MUTED);
      text('GST', cols.tax, y, { width: 40, align: 'right' }, 'bold', 8.5, MUTED);
      text('Amount', cols.total, y, { width: right - cols.total, align: 'right' }, 'bold', 8.5, MUTED);
      y += 18;
      line(y);
      y += 8;
    };
    head();
    for (const i of order.items) {
      if (y > 700) {
        doc.addPage();
        y = 48;
        head();
      }
      const top = y;
      text(i.productName, cols.item, y, { width: 232 }, 'bold', 9);
      text(`${i.brandName}, ${i.variantLabel} (${i.sku})${i.discount.isZero() ? '' : `\nDiscount ${formatInr(i.discount)}`}`, cols.item, doc.y + 1, { width: 232 }, 'regular', 8, MUTED);
      const bottom = doc.y;
      text(i.hsnCode ?? '', cols.hsn, top);
      text(String(i.quantity), cols.qty, top, { width: 22, align: 'right' });
      text(amount(i.unitPrice), cols.rate, top, { width: 60, align: 'right' });
      text(`${i.taxRate.toString()}%`, cols.tax, top, { width: 40, align: 'right' });
      text(amount(i.lineTotal), cols.total, top, { width: right - cols.total, align: 'right' });
      y = bottom + 10;
    }
    line(y);
    y += 12;
    if (y > 620) {
      doc.addPage();
      y = 48;
    }
    const sum = (label: string, value: string, strong = false) => {
      text(label, 330, y, { width: 130 }, strong ? 'bold' : 'regular', strong ? 11 : 9, strong ? INK : MUTED);
      text(value, 440, y, { width: right - 440, align: 'right' }, strong ? 'bold' : 'regular', strong ? 11 : 9);
      y += strong ? 20 : 15;
    };
    sum('Subtotal', formatInr(order.subtotal));
    if (!order.discountTotal.isZero()) sum(`Discount${order.couponCode ? ` (${order.couponCode})` : ''}`, `-${formatInr(order.discountTotal)}`);
    sum('Delivery', order.shippingFee.isZero() ? 'Free' : formatInr(order.shippingFee));
    y += 3;
    sum('Total', formatInr(order.total), true);
    if (!order.refundedTotal.isZero()) sum('Refunded', formatInr(order.refundedTotal));

    const byRate = new Map<string, { taxable: Dec; tax: Dec }>();
    for (const i of order.items) {
      const key = i.taxRate.toString();
      const row = byRate.get(key) ?? { taxable: ZERO, tax: ZERO };
      byRate.set(key, { taxable: row.taxable.plus(i.lineTotal).minus(i.taxIncluded), tax: row.tax.plus(i.taxIncluded) });
    }
    y += 10;
    text('GST included in the prices above', left, y, {}, 'bold', 9, MUTED);
    y += 15;
    for (const [rate, row] of byRate) {
      text(`${rate}% on ${formatInr(row.taxable)}: ${formatInr(row.tax)}`, left, y);
      y += 13;
    }
    text(`Thank you for shopping with ${this.env.SELLER_NAME}. ${BRAND.tagline}`, left, 770, { width: right - left, align: 'center' }, 'regular', 8.5, MUTED);
    doc.end();
    return done;
  }
}
