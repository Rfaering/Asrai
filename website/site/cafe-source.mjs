export const deskStyle = scheme => `  style desk fill:${scheme === 'dark' ? '#375d47' : '#dcf8b8'}`;

// The static fallback and the editable viewer start with the same graph.
export function cafeSource(scheme) {
  return `flowchart LR
  app[Mobile app] --> account[Account] --> points[Loyalty] --> rewards[Rewards] --> coupon[Voucher]
  app --> desk[Order desk] --> bar[Barista] --> pack[Pack order] --> pickup[Pickup]
  kiosk[Kiosk] --> desk --> food[Kitchen] --> pack --> deliver[Delivery]
  counter[Counter] --> desk --> payment[Payment] --> receipt[Receipt] --> email[Email]
  desk --> inventory[Inventory] --> restock[Restock] --> supplier[Supplier] --> shipment[Shipment]

  icon bar coffee
  icon food chef
  icon inventory database
${deskStyle(scheme)}`;
}
