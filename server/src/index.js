import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requireAdmin, requireUser } from './auth.js';
import { isSupabaseConfigured, supabase } from './supabase.js';
import { calculateQuote } from './pricing.js';
import { interpretBrief } from './assistant.js';

const app = express();
const port = Number(process.env.PORT || 4000);
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(',') || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok', databaseConfigured: isSupabaseConfigured }));
app.use('/api', (req, res, next) => req.path === '/health' ? next() : requireUser(req, res, next));

function handleDbError(res, error, status = 400) {
  console.error(error);
  return res.status(status).json({ error: error.message || 'The database request failed.' });
}

async function addActivity(bookingId, user, description) {
  const { error } = await supabase.from('activity_log').insert({
    booking_id: bookingId, actor_id: user.id, actor_name: user.full_name, description
  });
  if (error) console.error('Activity log write failed:', error);
}

app.get('/api/me', (req, res) => res.json({ profile: req.user }));

app.get('/api/dashboard', async (req, res) => {
  try {
    let bookingsQuery = supabase.from('bookings').select('id, title, event_date, venue, status, budget, client_id');
    let quotesQuery = supabase.from('quotations').select('id, status, total, balance, booking_id');
    if (req.user.role !== 'admin') {
      bookingsQuery = bookingsQuery.eq('client_id', req.user.id);
      quotesQuery = quotesQuery.eq('client_id', req.user.id);
    }
    const [bookingsResult, quotesResult, activityResult, invoicesResult] = await Promise.all([
      bookingsQuery.order('event_date', { ascending: true }),
      quotesQuery.order('created_at', { ascending: false }),
      supabase.from('activity_log').select('id, description, created_at, actor_name').order('created_at', { ascending: false }).limit(8),
      (() => {
        let query = supabase.from('invoices').select('balance');
        if (req.user.role !== 'admin') query = query.eq('client_id', req.user.id);
        return query;
      })()
    ]);
    if (bookingsResult.error) throw bookingsResult.error;
    if (quotesResult.error) throw quotesResult.error;
    if (activityResult.error) throw activityResult.error;
    if (invoicesResult.error) throw invoicesResult.error;
    const bookings = bookingsResult.data || [];
    const quotes = quotesResult.data || [];
    res.json({
      stats: {
        totalBookings: bookings.length,
        pendingEnquiries: bookings.filter((b) => b.status === 'enquiry').length,
        confirmedBookings: bookings.filter((b) => b.status === 'confirmed').length,
        upcomingEvents: bookings.filter((b) => b.event_date && new Date(b.event_date) >= new Date() && ['confirmed', 'in_production'].includes(b.status)).length,
        outstandingPayments:
          quotes.filter((q) => q.status === 'approved').reduce((sum, q) => sum + Number(q.total || 0), 0) +
          (invoicesResult.data || []).reduce((sum, invoice) => sum + Number(invoice.balance || 0), 0)
      },
      upcoming: bookings.filter((b) => b.event_date && new Date(`${b.event_date}T00:00:00`) >= new Date(new Date().toDateString())).slice(0, 6),
      bookings,
      quotations: quotes,
      activity: req.user.role === 'admin' ? activityResult.data || [] : []
    });
  } catch (error) { return handleDbError(res, error, 500); }
});

app.get('/api/bookings', async (req, res) => {
  let query = supabase.from('bookings').select('*, profiles:profiles!bookings_client_id_fkey(full_name,email)').order('event_date', { ascending: true });
  if (req.user.role !== 'admin') query = query.eq('client_id', req.user.id);
  const { data, error } = await query;
  if (error) return handleDbError(res, error, 500);
  res.json({ bookings: data });
});

app.post('/api/bookings', async (req, res) => {
  const { title, event_date, venue, event_type, band_configuration, performance_duration, audience_size, budget, special_requirements } = req.body;
  if (!title || !event_date || !venue) return res.status(400).json({ error: 'Event title, date, and venue are required.' });
  const clientId = req.user.role === 'admin' && req.body.client_id ? req.body.client_id : req.user.id;
  const { data, error } = await supabase.from('bookings').insert({
    client_id: clientId, title, event_date, venue, event_type, band_configuration: band_configuration || null, performance_duration,
    audience_size: audience_size || null, budget: budget || null, special_requirements,
    status: 'enquiry'
  }).select().single();
  if (error) return handleDbError(res, error);
  await addActivity(data.id, req.user, `New enquiry submitted: ${title}`);
  res.status(201).json({ booking: data });
});

app.patch('/api/bookings/:id', requireAdmin, async (req, res) => {
  const allowed = ['title', 'event_date', 'venue', 'event_type', 'band_configuration', 'performance_duration', 'audience_size', 'budget', 'special_requirements', 'status'];
  const update = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  if (!Object.keys(update).length) return res.status(400).json({ error: 'No editable booking fields were supplied.' });
  if (update.band_configuration === '') update.band_configuration = null;
  const { data, error } = await supabase.from('bookings').update(update).eq('id', req.params.id).select().single();
  if (error) return handleDbError(res, error);
  await addActivity(data.id, req.user, `Booking updated: ${data.title}`);
  res.json({ booking: data });
});

app.get('/api/quotations', async (req, res) => {
  let query = supabase.from('quotations').select('*, bookings:bookings!quotations_booking_id_fkey(title,event_date,venue)').order('created_at', { ascending: false });
  if (req.user.role !== 'admin') query = query.eq('client_id', req.user.id);
  const { data, error } = await query;
  if (error) return handleDbError(res, error, 500);
  res.json({ quotations: data });
});

app.post('/api/quotations', requireAdmin, async (req, res) => {
  try {
    const { booking_id, ...inputs } = req.body;
    if (!booking_id) return res.status(400).json({ error: 'A booking is required.' });
    const { data: booking, error: bookingError } = await supabase.from('bookings').select('id,client_id,title').eq('id', booking_id).single();
    if (bookingError) throw bookingError;
    const calculation = calculateQuote(inputs);
    const { data, error } = await supabase.from('quotations').insert({
      booking_id, client_id: booking.client_id, items: calculation.items, subtotal: calculation.subtotal,
      tax_rate: calculation.taxRate, tax: calculation.tax, total: calculation.total,
      deposit_percent: calculation.depositPercent, deposit: calculation.deposit, balance: calculation.balance,
      currency: calculation.currency, status: 'draft'
    }).select().single();
    if (error) throw error;
    await addActivity(booking_id, req.user, `Quotation prepared for ${booking.title}`);
    res.status(201).json({ quotation: data });
  } catch (error) { return handleDbError(res, error); }
});

app.get('/api/invoices', async (req, res) => {
  let query = supabase.from('invoices').select('*, bookings:bookings!invoices_booking_id_fkey(title,event_date,venue)').order('created_at', { ascending: false });
  if (req.user.role !== 'admin') query = query.eq('client_id', req.user.id);
  const { data, error } = await query;
  if (error) return handleDbError(res, error, 500);
  res.json({ invoices: data });
});

app.patch('/api/quotations/:id/status', async (req, res) => {
  const { status } = req.body;
  if (!['approved', 'declined'].includes(status)) return res.status(400).json({ error: 'Status must be approved or declined.' });
  const { data: existing, error: existingError } = await supabase.from('quotations').select('booking_id').eq('id', req.params.id).single();
  if (existingError) return handleDbError(res, existingError, 404);
  let query = supabase.from('quotations').update({ status }).eq('id', req.params.id);
  if (req.user.role !== 'admin') query = query.eq('client_id', req.user.id).eq('status', 'sent');
  else query = query.eq('status', 'draft');
  const { data, error } = await query.select().single();
  if (error) return handleDbError(res, error);
  const { error: bookingError } = await supabase.from('bookings').update({ status: status === 'approved' ? 'confirmed' : 'declined' }).eq('id', existing.booking_id);
  if (bookingError) console.error('Booking status update after quotation response failed:', bookingError);
  await addActivity(existing.booking_id, req.user, `Quotation ${status} by ${req.user.full_name || req.user.email}`);
  res.json({ quotation: data });
});

app.post('/api/quotations/:id/send', requireAdmin, async (req, res) => {
  const { data: quote, error: quoteError } = await supabase.from('quotations').select('booking_id').eq('id', req.params.id).single();
  if (quoteError) return handleDbError(res, quoteError, 404);
  const { data, error } = await supabase.from('quotations').update({ status: 'sent' }).eq('id', req.params.id).eq('status', 'draft').select().single();
  if (error) return handleDbError(res, error);
  const { error: bookingError } = await supabase.from('bookings').update({ status: 'quoted' }).eq('id', quote.booking_id);
  if (bookingError) console.error('Booking status update after quotation send failed:', bookingError);
  await addActivity(quote.booking_id, req.user, 'Quotation sent to client');
  res.json({ quotation: data });
});

app.post('/api/quotations/:id/invoice', requireAdmin, async (req, res) => {
  const { data: quote, error: quoteError } = await supabase.from('quotations').select('*').eq('id', req.params.id).eq('status', 'approved').single();
  if (quoteError) return handleDbError(res, quoteError);
  const { data, error } = await supabase.from('invoices').insert({
    quotation_id: quote.id, booking_id: quote.booking_id, client_id: quote.client_id,
    amount: quote.total, balance: quote.total, status: 'unpaid'
  }).select().single();
  if (error) return handleDbError(res, error);
  await supabase.from('quotations').update({ status: 'invoiced' }).eq('id', quote.id);
  res.status(201).json({ invoice: data });
});

app.post('/api/invoices/:id/payments', requireAdmin, async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero.' });
  const { data: invoice, error: invoiceError } = await supabase.from('invoices').select('*').eq('id', req.params.id).single();
  if (invoiceError) return handleDbError(res, invoiceError);
  if (amount > Number(invoice.balance)) return res.status(400).json({ error: 'Payment exceeds the outstanding balance.' });
  const { error } = await supabase.from('payments').insert({ invoice_id: invoice.id, amount, method: req.body.method || 'bank_transfer', reference: req.body.reference || null });
  if (error) return handleDbError(res, error);
  const balance = Math.round((Number(invoice.balance) - amount + Number.EPSILON) * 100) / 100;
  const { data, error: updateError } = await supabase.from('invoices').update({ balance, status: balance === 0 ? 'paid' : 'partial' }).eq('id', invoice.id).select().single();
  if (updateError) return handleDbError(res, updateError);
  res.status(201).json({ invoice: data });
});

app.get('/api/preparation/:bookingId', async (req, res) => {
  const { data: booking, error: bookingError } = await supabase.from('bookings').select('client_id').eq('id', req.params.bookingId).single();
  if (bookingError) return handleDbError(res, bookingError, 404);
  if (req.user.role !== 'admin' && booking.client_id !== req.user.id) return res.status(403).json({ error: 'You cannot access this event.' });
  const [prep, checklist] = await Promise.all([
    supabase.from('event_preparation').select('*').eq('booking_id', req.params.bookingId).maybeSingle(),
    supabase.from('checklist_items').select('*').eq('booking_id', req.params.bookingId).order('created_at')
  ]);
  if (prep.error) return handleDbError(res, prep.error, 500);
  if (checklist.error) return handleDbError(res, checklist.error, 500);
  res.json({ preparation: prep.data, checklist: checklist.data });
});

app.put('/api/preparation/:bookingId', requireAdmin, async (req, res) => {
  const { musicians, rehearsal_date, production_requirements, technical_rider } = req.body;
  const { data, error } = await supabase.from('event_preparation').upsert({
    booking_id: req.params.bookingId, musicians: musicians || [], rehearsal_date: rehearsal_date || null,
    production_requirements: production_requirements || '', technical_rider: technical_rider || ''
  }, { onConflict: 'booking_id' }).select().single();
  if (error) return handleDbError(res, error);
  res.json({ preparation: data });
});

app.post('/api/preparation/:bookingId/checklist', requireAdmin, async (req, res) => {
  if (!req.body.title?.trim()) return res.status(400).json({ error: 'Checklist item title is required.' });
  const { data, error } = await supabase.from('checklist_items').insert({ booking_id: req.params.bookingId, title: req.body.title.trim() }).select().single();
  if (error) return handleDbError(res, error);
  res.status(201).json({ item: data });
});

app.patch('/api/checklist/:id', requireAdmin, async (req, res) => {
  const { data, error } = await supabase.from('checklist_items').update({ completed: Boolean(req.body.completed) }).eq('id', req.params.id).select().single();
  if (error) return handleDbError(res, error);
  res.json({ item: data });
});

app.delete('/api/checklist/:id', requireAdmin, async (req, res) => {
  const { error } = await supabase.from('checklist_items').delete().eq('id', req.params.id);
  if (error) return handleDbError(res, error);
  res.status(204).end();
});

app.post('/api/assistant/interpret', async (req, res) => {
  try { res.json(await interpretBrief(req.body.brief)); }
  catch (error) { res.status(400).json({ error: error.message }); }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Unexpected server error.' });
});

app.listen(port, () => console.log(`Susan Augustt API listening on ${port}`));
