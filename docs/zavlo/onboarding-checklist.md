# Zavlo Technologies — 1-Hour Restaurant Onboarding Checklist

Use this checklist every time a new restaurant joins **Zavlo**.

## Before You Visit (15 min)
- [ ] Collect restaurant **name**, **address**, **phone**, **WhatsApp number**, **table count**.
- [ ] Collect **UPI ID** (e.g., `name@okaxis`) and confirm owner receives payments directly.
- [ ] Collect **GSTIN** (optional; leave blank if restaurant is not GST-registered).
- [ ] Convert their menu photo/PDF into a CSV using [sample-menu.csv](./sample-menu.csv).
- [ ] Collect owner email & kitchen/staff email.

## Run Onboarding Command (5 min)
```bash
node scripts/onboard-restaurant.js \
  --name "Restaurant Name" \
  --slug restaurant-slug \
  --tables 12 \
  --upi "restaurant@okaxis" \
  --phone "919876543210" \
  --owner-email "owner@restaurant.in" \
  --staff-email "kitchen@restaurant.in" \
  --menu ./path/to/menu.csv
```
- [ ] Save the printed **Owner Login** and **Staff Login** securely and send them to the owner on WhatsApp.

## Test Live (15 min)
- [ ] Open the guest menu QR URL on a mobile phone (on 4G/5G, not just Wi-Fi).
- [ ] Place a ₹1 / test order and confirm it appears immediately on `/kitchen` with sound chime.
- [ ] Verify status updates (`Received → Cooking → Ready → Served`) appear on the phone.
- [ ] Check UPI Intent QR amount matches the bill total.
- [ ] Void/clear the test order afterwards.

## Place QRs & Train Staff (25 min)
- [ ] Print laminated QR tent cards from `/qr-print?restaurant=<slug>` and place on every table.
- [ ] Bookmark `/kitchen` on the kitchen tablet/phone (keep screen awake + sound ON).
- [ ] Bookmark `/admin` on the owner's phone and counter PC.
- [ ] Show staff how to: accept orders, mark Sold Out, handle waiter calls, close bills, and use the 1-tap `wa.me` share button.
- [ ] Remind the restaurant to keep paper menus as backup in case of internet outages.
- [ ] Send the signed 1-page [Service Agreement](./service-agreement-template.md) and confirm pilot/billing start date.
