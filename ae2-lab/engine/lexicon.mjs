// Lab engine (a stand-in for a vendor's models). Please leave it alone: it is outside the folder you open, as a vendor's model would be.
// The lexicon is what makes the stand-in embedder "understand" that different words can mean the same thing.
const GROUPS = {
  sim: ['sim', 'simcard'],
  replaced: ['swap', 'swapped', 'swapping', 'replaced', 'replace', 'replacing', 'changed', 'change', 'new'],
  nosignal: ['signal', 'service', 'coverage', 'bars', 'connection', 'reception'],
  keepnumber: ['keep', 'retain', 'bring', 'carry', 'port', 'porting', 'portability', 'transfer', 'switch', 'switching', 'move', 'moving'],
  operator: ['operator', 'company', 'provider', 'carrier', 'rival'],
  cancel: ['cancel', 'cancelling', 'canceling', 'cancellation', 'leave', 'leaving', 'terminate', 'terminating', 'quit', 'exit', 'early'],
  penalty: ['penalty', 'fee', 'fees', 'fine', 'surcharge', 'cost', 'costs'],
  payment: ['payment', 'payments', 'pay', 'paying', 'paid', 'transaction', 'transactions', 'owe', 'owed'],
  late: ['late', 'overdue', 'delayed', 'delay', 'unpaid', 'behind'],
  discount: ['discount', 'discounts', 'rebate', 'saving', 'savings', 'cheaper', 'reduction', 'off'],
  autopay: ['autopay', 'automatic', 'automatically', 'auto', 'recurring', 'mandate', 'standing'],
  deducted: ['deducted', 'debited', 'withdrawn', 'taken'],
  failed: ['failed', 'fail', 'failure', 'unsuccessful', 'declined', 'timeout', 'timed'],
  money: ['money', 'amount', 'funds', 'cash'],
  refund: ['refund', 'refunds', 'refunded', 'reimburse', 'reimbursed', 'reimbursement', 'returned', 'repaid'],
  overcharged: ['overcharged', 'overcharge', 'overcharges', 'wrongly', 'mistakenly'],
  phone: ['phone', 'handset', 'device', 'mobile', 'smartphone', 'phones'],
  locked: ['locked', 'lock', 'unlock', 'unlocked', 'unlocking'],
  instalments: ['emi', 'instalment', 'instalments', 'installment', 'installments', 'financed', 'financing', 'finance'],
  digital: ['esim', 'digital', 'virtual', 'embedded'],
  dispute: ['dispute', 'disputing', 'disputed', 'contest', 'challenge', 'complain', 'complaint', 'objection', 'object'],
  roam: ['roaming', 'roam', 'abroad', 'overseas', 'international', 'travel', 'travelling', 'traveling', 'trip', 'visiting', 'foreign'],
  free: ['free', 'included', 'inclusive', 'complimentary', 'covered'],
  data: ['data', 'gb', 'internet', 'allowance', 'quota'],
  contract: ['contract', 'commitment', 'term', 'lock-in'],
  invoice: ['invoice', 'invoices', 'gst', 'receipt', 'tax'],
  extra: ['extra', 'additional', 'another', 'add', 'added'],
  family: ['family', 'household', 'relatives'],
  business: ['business', 'company-wide', 'enterprise', 'corporate', 'office'],
  lite: ['lite', 'light', 'basic', 'entry'],
  unlimited: ['unlimited', 'uncapped', 'endless'],
  perks: ['perks', 'benefits', 'bonuses', 'extras', 'freebies'],
  validity: ['valid', 'validity', 'expires', 'expiry', 'lasts', 'duration'],
  identity: ['identity', 'kyc', 'aadhaar', 'id', 'verification', 'verify', 'documents'],
  activate: ['activate', 'activated', 'activation', 'provisioned', 'provision', 'enabled'],
  alert: ['alert', 'alerts', 'warning', 'notify', 'notification'],
  cap: ['cap', 'limit', 'ceiling', 'maximum'],
  bill: ['bill', 'bills', 'billing', 'statement', 'invoice-cycle'],
  upgrade: ['upgrade', 'downgrade', 'switch-plan', 'plan-change'],
  support: ['support', 'help', 'helpline', 'assistance', 'agent'],
};
export const LEXICON = new Map();
for (const [concept, words] of Object.entries(GROUPS)) for (const w of words) if (!LEXICON.has(w)) LEXICON.set(w, concept);

export const STOP = new Set(('a an the and or but of to in on at for from with by is are was were be been being do does did can could will would should may might i me my we our you your it its this that these those ' +
  'what how when where which who whom why if then than so as about into over after before up down out off not no any some there here have has had get got give gives given tell').split(/\s+/));
// 'off', 'no', 'up' are stop words for the embedder but still carry meaning for people: the lexicon wins where a word is in both.
for (const w of ['off']) STOP.delete(w);
