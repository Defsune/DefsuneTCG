export type Page = { id: string; name: string; icon: string; stage?: number; about?: string }
const p = (id: string, name: string, icon: string, stage?: number, about?: string): Page => ({ id, name, icon, stage, about })
export const PAGES: Page[] = [
  p('home', 'Home', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'),
  p('notifications', 'Notifications', 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4'),
  p('analytics', 'Analytics', 'M4 20V10M10 20V4M16 20v-7M21 20H3'),
  p('reports', 'Reports', 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6'),
  p('inventory', 'Card Inventory', 'M8 3h11v15H8zM8 6H5v15h11v-3'),
  p('sealed', 'Sealed Products', 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9'),
  p('graded', 'Graded Cards', 'M6 3h12v18H6zM6 8h12M9 11h6v7H9z'),
  p('grading', 'Grading Submissions', 'M3 12l18-8-6 17-4-7zM11 14l10-10'),
  p('stock-bulk', 'Bulk Cards', 'M5 8h14v12H5zM7 5h10M9 2h6'),
  p('stock-pcg', 'PCG Graded Stock', 'M8 2h11v15H8zM5 6v15h11M11 6h5M11 9h5'),
  p('collections', 'Collections', 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM14 15h6v5h-6z', 3, 'Track how complete each set is, and build your own lists.'),
  p('sell', 'Sell', 'M4 12V4h8l8 8-8 8zM8 8h.01'),
  p('listings', 'Listing Assistant', 'M4 5h16v14H4zM8 9h8M8 13h5M16 16l1.5 1.5L20 14.5'),
  p('bulk', 'Bulk Listing Creator', 'M4 4h11v11H4zM8 18h12V8M7 9l2 2 3-4'),
  p('lot-builder', 'Lot Builder', 'M4 13h7v7H4zM13 13h7v7h-7zM8 4h8v7H8z'),
  p('purchases', 'Purchases', 'M12 4v12M7 11l5 5 5-5M4 20h16'),
  p('migration', 'Data Migration Center', 'M4 7h11M11 3l4 4-4 4M20 17H9M13 13l-4 4 4 4'),
  p('import', 'Import', 'M12 3v11M8 10l4 4 4-4M5 14v6h14v-6M5 4h3M16 4h3'),
  p('contracts', 'Purchase Contracts', 'M7 3h7l4 4v14H7zM14 3v4h4M9 12h6M9 15h4M9 19c1-1.5 2-1.5 3 0s2 1.5 3 0'),
  p('trades', 'Trades', 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4'),
  p('history', 'Transaction History', 'M12 7v5l3 2M12 3a9 9 0 1 1-9 9M3 5v5h5'),
  p('research', 'Market Research', 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM14.5 14.5L20 20M8 11l2-2 1.5 1.5L13 8'),
  p('portfolio', 'Portfolio', 'M4 20h16M4 16l5-5 4 3 7-8M16 6h4v4'),
  p('watchlist', 'Watchlist', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'),
  p('prices', 'Price Tracking', 'M3 17l6-6 4 4 8-8M15 7h6v6'),
  p('alerts', 'Price Alerts', 'M3 16l6-6 4 4 8-8M19 14v4M19 21v.01'),
  p('finance', 'Financial Dashboard', 'M4 19h16M6 16V9M11 16V5M16 16v-5M20 8l-4-4-5 3-5-1'),
  p('reconcile', 'Inventory Reconciliation', 'M4 6h9M4 12h6M4 18h6M14 15l2.500 2.500L21 12M17 6h3'),
  p('cash', 'Cash Tracker', 'M3 7h18v11H3zM12 10a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM6 10v.01M18 15v.01'),
  p('expenses', 'Expenses', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'),
  p('income', 'Other Income', 'M12 20V5M6 11l6-6 6 6'),
  p('invoices', 'Customer Invoices', 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h4'),
  p('customers', 'Customer Manager', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-3.500 3-6 7-6s7 2.500 7 6'),
  p('suppliers', 'Supplier Manager', 'M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM17 19a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z'),
  p('contacts', 'Contacts', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5a3 3 0 0 1 0 6M17.5 14.5c2 .8 3.5 2.800 3.5 5.500'),
  p('opening-stock', 'Opening Inventory', 'M4 8h16v12H4zM3 4h18v4H3zM10 12h4'),
  p('accountant', 'Accountant Export', 'M4 4h10v16H4zM14 8h6v12h-6M7 8h4M7 12h4M17 12v5M15 15l2 2 2-2'),
  p('tax-settings', 'Tax Settings', 'M5 19L19 5M7.500 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16.500 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'),
  p('scan', 'Scan', 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16'),
  p('calculator', 'Calculator', 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01'),
  p('backups', 'Backups', 'M12 15V4M8 8l4-4 4 4M4 14v6h16v-6'),
  p('settings', 'Settings', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4')]
const at = (...ids: string[]) => ids.map(i => PAGES.find(p => p.id === i)!)
export const ICON = Object.fromEntries(PAGES.map(p => [p.id, p.icon]))
/** Computer sidebar */
export const GROUPS = [{ name: 'Overview', pages: at('home', 'notifications', 'analytics', 'reports') }, { name: 'Inventory', pages: at('inventory', 'stock-bulk', 'stock-pcg', 'sealed', 'graded', 'grading', 'import', 'migration', 'collections') }, { name: 'Trading', pages: at('sell', 'listings', 'bulk', 'lot-builder', 'purchases', 'contracts', 'trades', 'history') }, { name: 'People', pages: at('customers', 'suppliers') }, { name: 'Private', pages: at('cash') }, { name: 'Accounting', pages: at('finance', 'reconcile', 'expenses', 'income', 'invoices', 'contacts', 'opening-stock', 'accountant', 'tax-settings') }, { name: 'Prices', pages: at('portfolio', 'prices', 'watchlist', 'alerts', 'research') }, { name: 'Tools', pages: at('scan', 'calculator', 'backups', 'settings') }]
/** Phone: everything that is not in the bottom bar */
export const MORE = [{ name: 'Bring your data', pages: at('migration', 'import') }, { name: 'Attention', pages: at('notifications') }, { name: 'Portfolio and prices', pages: at('portfolio', 'prices', 'watchlist', 'alerts', 'research') }, { name: 'Accounting', pages: at('finance', 'reconcile', 'accountant', 'expenses', 'invoices', 'income', 'contacts', 'opening-stock', 'tax-settings') }, { name: 'People', pages: at('customers', 'suppliers') }, { name: 'Stock by quantity', pages: at('stock-bulk', 'stock-pcg') }, { name: 'Private, only for you', pages: at('cash') }, { name: 'Add many at once', pages: at('import') }, { name: 'Grading', pages: at('graded', 'grading') }, { name: 'Selling', pages: at('listings', 'bulk', 'lot-builder') }, { name: 'Activity', pages: at('history', 'purchases', 'contracts', 'trades') }, { name: 'Collection', pages: at('collections', 'sealed') }, { name: 'Insight', pages: at('analytics', 'reports') }, { name: 'Tools', pages: at('calculator', 'backups', 'settings') }]
const ALIAS: Record<string, string> = { '': 'home', dashboard: 'home', scanner: 'scan', sales: 'sell-history', backup: 'backups' }
export const clean = (r: string) => ALIAS[r] ?? r
/** The menu entry a screen belongs to */
export function parent(route: string) {
  if (PAGES.some(p => p.id === route)) return route
  if (/^(sell|quick)-/.test(route)) return 'sell'
  if (/^reminder/.test(route) || route === 'notice-settings') return 'notifications'
  if (/^stock-(bulk|pcg)-/.test(route)) return route.split('-').slice(0, 2).join('-')
  if (route.startsWith('item-') || route === 'add-card') return 'inventory'
  if (route.startsWith('expense-')) return 'expenses'
  if (route.startsWith('finance-')) return 'finance'
  if (route.startsWith('reconcile-')) return 'reconcile'
  if (route.startsWith('invoice-')) return 'invoices'
  if (route.startsWith('contact-')) return 'contacts'
  if (route.startsWith('income-')) return 'income'
  if (route.startsWith('tx-')) return 'history'
  if (route.startsWith('purchase-')) return 'purchases'
  if (route.startsWith('prices-edit')) return 'inventory'
  if (route.startsWith('migration-')) return 'migration'
  if (route === 'outside-invoices') return 'invoices'
  if (route.startsWith('import-')) return 'import'
  if (route.startsWith('grading-')) return 'grading'
  if (route.startsWith('graded-')) return 'graded'
  if (route.startsWith('listing-')) return 'listings'
  if (route.startsWith('bulk-')) return 'bulk'
  if (route === 'lot-select') return 'lot-builder'
  if (route.startsWith('research-')) return 'research'
  if (route.startsWith('price-') || route.startsWith('prices-')) return 'prices'
  if (route.startsWith('trade-')) return 'trades'
  if (route.startsWith('contract-') || route === 'contracts-new') return 'contracts'
  if (route === 'open-new') return 'sealed'
  return ['sync', 'design', 'device'].includes(route) ? 'settings' : route
}
export const TAB = (page: string) => page === 'home' ? 'home' : ['inventory', 'stock-bulk', 'stock-pcg', 'sealed', 'collections', 'graded', 'grading', 'import', 'migration'].includes(page) ? 'inventory' : page === 'scan' ? 'scan' : ['sell', 'listings', 'bulk', 'lot-builder'].includes(page) ? 'sell' : 'more'
