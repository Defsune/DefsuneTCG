import { ContractPage, Contracts, NewContract } from './screens/contracts'
import { Component, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { GROUPS, ICON, PAGES, TAB, parent } from './nav'
import * as auth from './lib/auth'
import { getMeta, setMeta } from './lib/idb'
import { startSync, sync, onChange } from './lib/sync'
import { applyUpdate, installState, onInstall, startInstall } from './lib/install'
import { Brand, Icon, LOGO, PREVIEW, to, useRoute } from './ui'
import { Connect, Login, SecondStep } from './screens/entry'
import { Analytics, Coming, Home, Reports } from './screens/home'
import { Inventory, ItemPage } from './screens/inventory'
import { Scan } from './screens/scan'
import { NewSale, QuickSell, Sell } from './screens/sell'
import { Calculator } from './screens/calculator'
import { History, TxPage } from './screens/history'
import { Backup, Design, More, Settings, SyncCentre, SyncPill } from './screens/system'
import { BulkCreator, BulkEdit, BulkSelect, LotBuilder, LotSelect } from './screens/bulk'
import { Expenses, Finance, IncomeList, IncomePage, NewExpense, OpeningStock, Review, TaxSettings } from './screens/finance'
import { Alerts, Portfolio, PriceCard, PriceStatus, PriceWatcher, Prices, Watchlist } from './screens/portfolio'
import { Reconcile, ReconcileReports } from './screens/reconcile'
import { CashTracker } from './screens/cash'
import { PriceEdit } from './screens/priceedit'
import { Migration, MigrationCheck, MovePhotos, MoveReview, OpeningGuide, OutsideInvoices, Saving } from './screens/moving'
import { Bell, NoticeSettings, NoticeWatcher, Notifications, ReminderPage, Reminders } from './screens/notices'
import { ContactPage, Contacts, Manager } from './screens/people'
import { CountedAdd, CountedAdjust, CountedPage, CountedSell } from './screens/counted'
import { Accountant, InvoiceNew, InvoicePage, Invoices } from './screens/invoices'
import { ListingPage, Listings, Marketplaces, NewListing } from './screens/listings'
import { CorrectCosts, GradedCards, GradedEdit, GradedNew, ReturnPage, SubmissionForm, SubmissionPage, Submissions } from './screens/grading'
import { Import, ImportHistory, ImportResult } from './screens/import'
import { SalesHistory } from './screens/sales'
import { Purchases } from './screens/purchases'
import { NewOpening, NewPurchase, NewTrade } from './screens/acquire'
import { Backups, Banner, NoSync, PhoneSettings, Pill, Welcome } from './screens/phone'
import { openLast } from './lib/store'
import { AddCard } from './screens/add'
import { preloadCards, useCards } from './lib/cards'
import { preloadGames, useGames } from './lib/games'
import { CardReport, Research, RunPage, Sources } from './screens/research'
import { keepPictures, startSite } from './lib/pictures'
import { useItems } from './screens/parts'
import { rescue } from './lib/vault'
import { startCopy } from './lib/copy'
import { startTouch } from './lib/touch'
import { Device } from './screens/device'

function Screen({ route, email, signedOut }: { route: string; email: string; signedOut: () => void }) {
  const rest = route.slice(route.indexOf('-') + 1), page = PAGES.find(p => p.id === route)
  if (route.startsWith('item-')) return <ItemPage key={rest} id={rest} />
  for (const [k, S] of [['contract-', (x: string) => <ContractPage key={x} id={x} />], ['invoice-new-', (x: string) => <InvoiceNew key={x} record={x} />], ['invoice-fix-', (x: string) => <InvoiceNew key={x} fix={x} />], ['invoice-', (x: string) => <InvoicePage key={x} id={x} />], ['contact-', (x: string) => <ContactPage key={x} id={x} />], ['income-', (x: string) => <IncomePage key={x} id={x} />]] as const) if (route.startsWith(k)) return S(route.slice(k.length))
  if (route.startsWith('reminder-')) return <ReminderPage key={rest} id={rest} />
  if (route.startsWith('tx-')) return <TxPage key={rest} id={rest} />
  if (route.startsWith('listing-') && !['listing-new', 'listing-markets'].includes(route)) return <ListingPage key={rest} id={rest} />
  if (route.startsWith('prices-edit-')) return <PriceEdit key={route} from={route.slice(12)} />
  if (route.startsWith('import-') && !['import-quick', 'import-history'].includes(route)) return <ImportResult key={rest} id={rest} />
  if (route === 'grading-new') return <SubmissionForm key="new" />
  for (const [k, S] of [['grading-edit-', SubmissionForm], ['grading-return-', ReturnPage], ['grading-costs-', CorrectCosts], ['graded-edit-', GradedEdit], ['grading-', SubmissionPage]] as const) if (route.startsWith(k)) return <S key={route} id={route.slice(k.length)} />
  if (route.startsWith('quick-')) return <QuickSell key={rest} id={rest} />
  if (route.startsWith('price-')) return <PriceCard key={route} r={route.slice(6)} />
  if (route.startsWith('research-card-')) return <CardReport key={route} id={route.slice(14)} />
  if (route.startsWith('research-run-')) return <RunPage key={route} id={route.slice(13)} />
  switch (route) {
    case 'research': return <Research />; case 'research-sources': return <Sources />
    case 'home': return <Home />; case 'analytics': return <Analytics />; case 'reports': return <Reports />
    case 'inventory': return <Inventory key="cards" />; case 'sealed': return <Inventory key="sealed" sealed />; case 'scan': return <Scan />
    case 'sell': return <Sell />; case 'sell-new': return <NewSale />; case 'sell-quick': return <QuickSell />; case 'sell-select': return <Inventory key="choose" choose />; case 'sell-calculator': return <Calculator sale />; case 'sell-history': return <SalesHistory />
    case 'graded': return <GradedCards />; case 'graded-new': return <GradedNew />; case 'grading': return <Submissions />
    case 'import': return <Import />; case 'import-quick': return <Import quick />; case 'import-history': return <ImportHistory />
    case 'portfolio': return <Portfolio />; case 'prices': return <Prices />; case 'prices-status': return <PriceStatus />; case 'watchlist': return <Watchlist />; case 'alerts': return <Alerts />; case 'reconcile': return <Reconcile />; case 'reconcile-reports': return <ReconcileReports />; case 'customers': return <Manager key="c" role="customer" />; case 'suppliers': return <Manager key="s" role="supplier" />; case 'notifications': return <Notifications />; case 'reminders': return <Reminders />; case 'notice-settings': return <NoticeSettings />; case 'prices-edit': return <PriceEdit />; case 'migration': return <Migration />; case 'migration-review': return <MoveReview />; case 'migration-photos': return <MovePhotos />; case 'migration-opening': return <OpeningGuide />; case 'migration-check': return <MigrationCheck />; case 'outside-invoices': return <OutsideInvoices />; case 'cash': return <CashTracker />; case 'stock-bulk': return <CountedPage key="bulk" m="bulk" />; case 'stock-bulk-sell': return <CountedSell key="bulk" m="bulk" />; case 'stock-bulk-add': return <CountedAdd key="bulk" m="bulk" />; case 'stock-bulk-adjust': return <CountedAdjust key="bulk" m="bulk" />; case 'stock-pcg': return <CountedPage key="pcg" m="pcg" />; case 'stock-pcg-sell': return <CountedSell key="pcg" m="pcg" />; case 'stock-pcg-add': return <CountedAdd key="pcg" m="pcg" />; case 'stock-pcg-adjust': return <CountedAdjust key="pcg" m="pcg" />; case 'finance': return <Finance />; case 'finance-review': return <Review />; case 'expenses': return <Expenses />; case 'income': return <IncomeList />; case 'contacts': return <Contacts />; case 'opening-stock': return <OpeningStock />; case 'tax-settings': return <TaxSettings />; case 'invoices': return <Invoices />; case 'accountant': return <Accountant />; case 'bulk': return <BulkCreator />; case 'bulk-select': return <BulkSelect />; case 'lot-select': return <LotSelect />; case 'lot-builder': return <LotBuilder />; case 'bulk-edit': return <BulkEdit />; case 'listings': return <Listings />; case 'listing-new': return <NewListing />; case 'listing-markets': return <Marketplaces />
    case 'purchases': return <Purchases />; case 'trades': return <History key="t" only="trade" />; case 'history': return <History key="h" />; case 'expense-new': return <NewExpense />; case 'calculator': return <Calculator />
    case 'add-card': return <AddCard />; case 'purchase-new': return <NewPurchase own={false} />; case 'purchase-own': return <NewPurchase own />; case 'trade-new': return <NewTrade />; case 'contracts': return <Contracts />; case 'contracts-new': return <NewContract />; case 'open-new': return <NewOpening />
    case 'settings': return PREVIEW ? <PhoneSettings /> : <Settings email={email} signedOut={signedOut} />; case 'sync': return PREVIEW ? <NoSync /> : <SyncCentre />; case 'backups': return PREVIEW ? <Backups /> : <Backup />; case 'device': return <Device />; case 'design': return <Design />; case 'more': return <More />
  }
  return page ? <Coming page={page} group={GROUPS.find(g => g.pages.includes(page))!.name} /> : <div className="empty"><h1>Page not found</h1><a className="btn primary" href={to('home')}>Open Home</a></div>
}
function Shell({ email, signedOut }: { email: string; signedOut: () => void }) {
  const route = useRoute(), here = parent(route), tabNow = TAB(here), cur = (on: boolean) => on ? 'page' as const : undefined
  const [inst, setInst] = useState(installState()); useEffect(() => onInstall(() => setInst(installState())), [])
  const tab = (id: string, n: string, d: string, c = '') => <a key={id} className={c} href={to(id)} aria-current={cur(tabNow === id)}><Icon d={d} size={id === 'scan' ? 24 : 21} />{n}</a>
  return <div className="shell"><a className="skip btn" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')!.focus() }}>Skip to content</a>
    <nav className="rail" aria-label="Main"><Brand />{GROUPS.map(g => <div className="group" key={g.name}><span>{g.name}</span>{g.pages.map(p => <a key={p.id} className="link" href={to(p.id)} aria-current={cur(here === p.id)}><Icon d={p.icon} size={18} />{p.name}</a>)}</div>)}</nav>
    <main className="main" id="main" tabIndex={-1} style={{ outline: 'none' }}>{PREVIEW && <Banner />}<div className="topbar"><Brand />{PREVIEW && <Bell />}{PREVIEW ? <Pill /> : <SyncPill />}<a className="btn desk" href={to('scan')}>Scan card</a><a className="btn primary desk" href={to('sell-new')}>New sale</a></div><Guard inside={route}><Screen route={route} email={email} signedOut={signedOut} /></Guard></main>
    <nav className="tabs-bottom" aria-label="Main, compact">{tab('home', 'Home', ICON.home)}{tab('inventory', 'Inventory', ICON.inventory)}{tab('scan', 'Scan', ICON.scan, 'scan')}{tab('sell', 'Sell', ICON.sell)}{tab('more', 'More', 'M4 7h16M4 12h16M4 17h16')}</nav>
    {inst.updateReady && <div className="toast" role="status"><span>An update is ready.</span><button className="btn primary" onClick={applyUpdate}>Update now</button></div>}</div>
}
type Stage = 'loading' | 'connect' | 'login' | 'second' | 'app'
let started = false
function App() {
  const [stage, setStage] = useState<Stage>('loading'), [email, setEmail] = useState(''), [again, setAgain] = useState(false)
  const decide = async () => {
    if (!(await auth.loadConfig())) return setStage('connect')
    const s = await auth.getSession(); if (!s) return setStage('login')
    setEmail(s.user.email)
    if (!auth.isComplete(s)) return setStage('second')
    setAgain(!!(await getMeta('login_needed'))); setStage('app'); if (!started) { started = true; startSync() } else void sync(true)
  }
  useEffect(() => { void decide(); return onChange(() => void getMeta('login_needed').then(x => setAgain(!!x)).catch(() => {})) }, [])
  const [relog, setRelog] = useState(false)
  if (stage === 'loading') return <main className="entry"><div><img className="logo" src={LOGO} alt="DEFSUNETCG" /></div></main>
  if (stage === 'connect') return <Connect done={() => void decide()} />
  if (stage === 'login' || relog) return <Login notice={relog ? 'Your records stay on this device.' : undefined} reconnect={relog ? undefined : () => void setMeta('config', undefined).then(() => setStage('connect'))} done={() => { setRelog(false); void decide() }} />
  if (stage === 'second') return <SecondStep done={() => void decide()} cancel={() => void setMeta('session', undefined).then(() => setStage('login'))} />
  return <><Shell email={email} signedOut={() => location.replace('/')} />{again && <div className="toast" role="status"><span>Log in to continue syncing.</span><button className="btn primary" onClick={() => setRelog(true)}>Log in</button></div>}</>
}
/** A way out when something breaks: your records as a file, read straight from the phone's storage. */
function Rescue() { const [m, set] = useState(''), [busy, setBusy] = useState(false); return <div className="stack" style={{ marginTop: 12 }}><button className="btn" disabled={busy} onClick={() => { setBusy(true); void rescue().then(r => set(!r ? 'There are no records of your own on this phone yet.' : r.records ? `${r.records.toLocaleString('en-IE')} changes were handed to your phone as a file, without photos.${r.lost ? ` ${r.lost} could not be read.` : ''} Look for it in Downloads.` : 'The records could not be read. They are still on the phone.')).catch(() => set('The file could not be saved. Your records are still on the phone.')).finally(() => setBusy(false)) }}>{busy ? 'Reading…' : 'Save a copy of my records'}</button>{m && <p className="small" role="status">{m}</p>}</div> }
/** Catches a page that fails. Inside the app only that page is replaced, so the menu still works. */
class Guard extends Component<{ children: ReactNode; inside?: string }, { broken: string }> {
  componentDidUpdate(was: { inside?: string }) { if (was.inside !== this.props.inside && this.state.broken) this.setState({ broken: '' }) }
  state = { broken: '' }; static getDerivedStateFromError(e: unknown) { return { broken: String((e as Error)?.message ?? e).slice(0, 160) || 'Unknown' } }
  render() {
    if (!this.state.broken) return this.props.children
    const box = <div className="empty"><h1 style={{ fontSize: 26 }}>This page stopped working</h1><p>Your saved records are safe on this device.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn primary" onClick={() => { location.hash = '#view-home'; if (!this.props.inside) location.reload() }}>Open Home</button><button className="btn" onClick={() => location.reload()}>Reload</button></div>{PREVIEW && <Rescue />}<p className="small slate">Version {__VERSION__}. {this.state.broken}</p></div>
    return this.props.inside ? box : <main className="entry"><div><img className="logo" src={LOGO} alt="DEFSUNETCG" />{box}</div></main>
  }
}
/** Keeps the pictures of your cards on the phone while the app is open. */
function Pictures() { const { list } = useItems(), cards = useCards(), games = useGames(); useEffect(() => { if (cards.state !== 'ready' || games.state === 'loading') return; const run = () => void keepPictures(list.filter(i => i.kind === 'card')), t = setTimeout(run, 600); addEventListener('online', run); addEventListener('pictures-missing', run); return () => { clearTimeout(t); removeEventListener('online', run); removeEventListener('pictures-missing', run) } }, [list, cards.state, games.state]); return null }
function Phone() {
  const [state, set] = useState<'loading' | 'welcome' | 'open' | 'broken'>('loading')
  useEffect(() => { void openLast().then(x => { set(x ? 'open' : 'welcome'); void startCopy().catch(() => {}); preloadCards(); preloadGames(); if (x === 'real') void navigator.storage?.persist?.().catch(() => {}) }).catch(() => set('broken')) }, [])
  if (state === 'loading') return <main className="entry"><div><img className="logo" src={LOGO} alt="DEFSUNETCG" /></div></main>
  if (state === 'broken') return <main className="entry"><div><img className="logo" src={LOGO} alt="DEFSUNETCG" /><div className="empty"><h1 style={{ fontSize: 26 }}>Your records could not be opened</h1><p>They are still stored on this phone and nothing was deleted. Don’t clear Chrome’s data. Close the app and open it again first. If this message stays, tell Claude.</p><button className="btn primary" onClick={() => location.reload()}>Try again</button><Rescue /></div></div></main>
  return state === 'welcome' ? <Welcome open={() => set('open')} /> : <><Pictures /><PriceWatcher /><NoticeWatcher /><Saving /><Shell email="" signedOut={() => {}} /></>
}
startTouch()
createRoot(document.getElementById('root')!).render(<Guard>{PREVIEW ? <Phone /> : <App />}</Guard>)
startSite()
if (!PREVIEW) void startInstall().catch(() => {})
