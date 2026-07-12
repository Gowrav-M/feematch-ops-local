# FeeMatch Ops — Official Asset Manifest

**Date:** 2026-07-11
**Status:** Assets not yet downloaded — this is a planning manifest

## Important Note

Official brand logos have **not** been downloaded or added to the application yet. This manifest documents the assets that should be sourced and where they will be used. No partnership is implied.

## Planned Assets

### 1. Microsoft Excel

| Field | Value |
|-------|-------|
| Asset | Microsoft Excel logo |
| Official source | Microsoft Brand Assets |
| Source URL | https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks |
| Local path (planned) | `public/brands/excel.svg` |
| File format | SVG |
| Usage location | Imports view — "Import from Excel" card |
| Alt text | "Microsoft Excel" |
| Optimisation | SVG, no rasterisation needed |
| Brand restrictions | Do not modify colours or proportions. Use only official Microsoft brand assets. |

### 2. Google Sheets

| Field | Value |
|-------|-------|
| Asset | Google Sheets logo |
| Official source | Google Brand Resource Center |
| Source URL | https://about.google/brand-resource-center/ |
| Local path (planned) | `public/brands/google-sheets.svg` |
| File format | SVG |
| Usage location | Imports view — "Import from Google Sheets" card |
| Alt text | "Google Sheets" |
| Optimisation | SVG |
| Brand restrictions | Follow Google's brand guidelines. Do not recolour. |

### 3. WhatsApp

| Field | Value |
|-------|-------|
| Asset | WhatsApp Business logo |
| Official source | WhatsApp Brand Resources |
| Source URL | https://www.whatsapp.com/brand/ |
| Local path (planned) | `public/brands/whatsapp.svg` |
| File format | SVG |
| Usage location | Messages view, Settings — WhatsApp configuration |
| Alt text | "WhatsApp" |
| Optimisation | SVG |
| Brand restrictions | Follow WhatsApp brand guidelines. Use "Connect WhatsApp" or "Compatible with WhatsApp" wording. Do not claim partnership. |

### 4. Razorpay

| Field | Value |
|-------|-------|
| Asset | Razorpay logo |
| Official source | Razorpay Brand Assets |
| Source URL | https://razorpay.com/brand/ |
| Local path (planned) | `public/brands/razorpay.svg` |
| File format | SVG |
| Usage location | Settings — Payment Sources, Webhook configuration |
| Alt text | "Razorpay" |
| Optimisation | SVG |
| Brand restrictions | Use "Compatible with Razorpay" wording. Do not claim official partnership. |

### 5. Cashfree

| Field | Value |
|-------|-------|
| Asset | Cashfree logo |
| Official source | Cashfree Brand Assets |
| Source URL | https://www.cashfree.com/brand |
| Local path (planned) | `public/brands/cashfree.svg` |
| File format | SVG |
| Usage location | Settings — Payment Sources, Webhook configuration |
| Alt text | "Cashfree" |
| Optimisation | SVG |
| Brand restrictions | Use "Compatible with Cashfree" wording. Do not claim official partnership. |

### 6. Supabase

| Field | Value |
|-------|-------|
| Asset | Supabase logo |
| Official source | Supabase Brand Assets |
| Source URL | https://supabase.com/brand |
| Local path (planned) | `public/brands/supabase.svg` |
| File format | SVG |
| Usage location | Not currently displayed in UI. Would be used in Settings — Integrations if added. |
| Alt text | "Supabase" |
| Optimisation | SVG |
| Brand restrictions | Follow Supabase brand guidelines. |

## Wording Rules

- Use "Connect [service]" for integration setup
- Use "Import from [service]" for import sources
- Use "Compatible with [service]" for supported integrations
- Never use "Official partner" or "Powered by" unless verified
- Never recolour logos against brand guidance

## Current Status

**No official brand assets have been downloaded or added to the application.** The application currently uses generic Lucide icons for all integration references. Adding official assets requires:
1. Downloading from official sources
2. Verifying brand guidelines
3. Adding SVG files to `public/brands/`
4. Updating Imports and Settings views to use the assets
5. Adding appropriate alt text

This is a **known gap** that should be addressed before pilot launch.
