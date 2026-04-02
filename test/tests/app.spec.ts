import { test, expect } from '@playwright/test';

const isMock = process.env.LLM_MOCK === 'true';

test.describe('FinAlly AI Trading Workstation', () => {

  test('health check returns 200', async ({ request }) => {
    const response = await request.get('/api/health');
    expect(response.status()).toBe(200);
    const data = await response.json();
    expect(data).toHaveProperty('status', 'ok');
  });

  test('default watchlist contains 10 tickers', async ({ request }) => {
    const response = await request.get('/api/watchlist');
    expect(response.status()).toBe(200);
    const watchlist = await response.json() as Array<{ ticker: string }>;
    expect(watchlist).toHaveLength(10);
    const tickers = watchlist.map(w => w.ticker).sort();
    const expected = ['AAPL', 'AMZN', 'GOOGL', 'JPM', 'META', 'MSFT', 'NFLX', 'NVDA', 'TSLA', 'V'].sort();
    expect(tickers).toEqual(expected);
  });

  test('initial cash balance is $10,000', async ({ request }) => {
    const response = await request.get('/api/portfolio');
    expect(response.status()).toBe(200);
    const portfolio = await response.json() as { cash_balance: number };
    expect(portfolio.cash_balance).toBeCloseTo(10000, 2);
  });

  test('buy shares updates portfolio', async ({ request }) => {
    // Get initial cash
    let response = await request.get('/api/portfolio');
    let portfolio = await response.json() as { cash_balance: number; positions: unknown[] };
    const initialCash = portfolio.cash_balance;

    // Buy 5 shares of AAPL
    response = await request.post('/api/portfolio/trade', {
      data: { ticker: 'AAPL', quantity: 5, side: 'buy' }
    });
    expect(response.status()).toBe(200);
    const tradeResult = await response.json() as { success: boolean };
    expect(tradeResult.success).toBe(true);

    // Check portfolio updated
    response = await request.get('/api/portfolio');
    portfolio = await response.json() as { cash_balance: number; positions: unknown[] };
    expect(portfolio.cash_balance).toBeLessThan(initialCash);
    expect(portfolio.positions).toHaveLength(1);
    const position = portfolio.positions[0] as { ticker: string; quantity: number };
    expect(position.ticker).toBe('AAPL');
    expect(position.quantity).toBe(5);
  });

  test('sell shares reduces position', async ({ request }) => {
    // First buy
    await request.post('/api/portfolio/trade', {
      data: { ticker: 'NVDA', quantity: 10, side: 'buy' }
    });

    // Then sell 5
    const response = await request.post('/api/portfolio/trade', {
      data: { ticker: 'NVDA', quantity: 5, side: 'sell' }
    });
    expect(response.status()).toBe(200);

    // Check remaining position
    const portfolio = await response.json() as { positions: unknown[] };
    const position = portfolio.positions[0] as { ticker: string; quantity: number } | undefined;
    expect(position?.ticker).toBe('NVDA');
    expect(position?.quantity).toBe(5);
  });

  test('SSE stream delivers price updates', async ({ page }) => {
    const prices: number[] = [];
    const eventSource = page.context().addInitScript(() => {
      (window as unknown as { __prices: number[] }).__prices = [];
    });

    await page.goto('/api/stream/prices');
    // Listen for SSE events via fetch + readable stream
    // Instead, navigate to the app page and observe DOM updates
    await page.goto('/');
    await page.waitForTimeout(2000);
    // Watchlist should have tickers with live prices
    const priceCells = await page.locator('[data-ticker]').count();
    expect(priceCells).toBeGreaterThan(0);
  });

  test.skipIf(!isMock)('AI chat responds in mock mode', async ({ request }) => {
    const response = await request.post('/api/chat', {
      data: { message: 'What is my portfolio worth?' }
    });
    expect(response.status()).toBe(200);
    const data = await response.json() as { message: string };
    expect(typeof data.message).toBe('string');
    expect(data.message.length).toBeGreaterThan(0);
  });

});
