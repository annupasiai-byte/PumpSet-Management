import type {
  ActiveSession,
  Farmer,
  FarmerLedgerSummary,
  IrrigationSession,
  PaymentRecord,
  TimerSegment,
} from '../types';

export function roundTo2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes actual engine running seconds from timestamp segments.
 * Paused intervals (gaps between segments) are completely excluded.
 */
export function computeRunningSeconds(segments: TimerSegment[], nowMs: number = Date.now()): number {
  let totalMs = 0;
  for (const seg of segments) {
    const end = seg.stoppedAt !== null ? seg.stoppedAt : nowMs;
    if (end > seg.startedAt) {
      totalMs += end - seg.startedAt;
    }
  }
  return Math.floor(totalMs / 1000);
}

/**
 * Computes total paused seconds between initial start and now/end.
 */
export function computePausedSeconds(
  segments: TimerSegment[],
  createdAt: number,
  endMs: number = Date.now()
): number {
  const runningSeconds = computeRunningSeconds(segments, endMs);
  const totalElapsedSeconds = Math.max(0, Math.floor((endMs - createdAt) / 1000));
  return Math.max(0, totalElapsedSeconds - runningSeconds);
}

/**
 * Automatic Payment Calculator:
 * Formula: Total payment = Total running seconds / 3600 * Hourly rate
 * Accurate to two decimal places.
 */
export function calculatePayment(runningSeconds: number, hourlyRate: number): number {
  if (runningSeconds <= 0 || hourlyRate <= 0) return 0;
  return roundTo2((runningSeconds / 3600) * hourlyRate);
}

export function splitSeconds(totalSeconds: number): {
  hours: number;
  minutes: number;
  seconds: number;
} {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return { hours, minutes, seconds };
}

export function formatClockHMS(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitSeconds(totalSeconds);
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatHoursMinutesHindi(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitSeconds(totalSeconds);
  if (hours === 0 && minutes === 0) {
    return `${seconds} सेकंड`;
  }
  if (hours === 0) {
    return `${minutes} मिनट`;
  }
  if (minutes === 0) {
    return `${hours} घंटे`;
  }
  return `${hours} घंटे ${minutes} मिनट`;
}

export function formatDecimalHours(totalSeconds: number): string {
  const hrs = Math.max(0, totalSeconds) / 3600;
  return `${hrs.toFixed(2)} घंटे`;
}

export function formatCurrencyINR(amount: number): string {
  const rounded = roundTo2(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(rounded));
  return rounded < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatDateHindi(timestamp: number): string {
  return new Intl.DateTimeFormat('hi-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function formatDateTimeHindi(timestamp: number): string {
  return new Intl.DateTimeFormat('hi-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(timestamp));
}

export function formatTimeHindi(timestamp: number): string {
  return new Intl.DateTimeFormat('hi-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(new Date(timestamp));
}

export function getLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalMonthKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getPauseCount(segments: TimerSegment[]): number {
  return Math.max(0, segments.length - 1);
}

export function computeActiveMetrics(session: ActiveSession | null, nowMs: number) {
  if (!session) {
    return {
      runningSeconds: 0,
      pausedSeconds: 0,
      amount: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    };
  }
  const runningSeconds = computeRunningSeconds(session.segments, nowMs);
  const pausedSeconds = computePausedSeconds(session.segments, session.createdAt, nowMs);
  const amount = calculatePayment(runningSeconds, session.hourlyRate);
  const { hours, minutes, seconds } = splitSeconds(runningSeconds);
  return { runningSeconds, pausedSeconds, amount, hours, minutes, seconds };
}

export function buildFarmerLedgerSummaries(
  farmers: Farmer[],
  sessions: IrrigationSession[],
  payments: PaymentRecord[]
): FarmerLedgerSummary[] {
  return farmers.map((farmer) => {
    const fSessions = sessions.filter((s) => s.farmerId === farmer.id);
    const fPayments = payments.filter((p) => p.farmerId === farmer.id);

    const totalRunningSeconds = fSessions.reduce((acc, s) => acc + s.totalRunningSeconds, 0);
    const totalIrrigationCharges = roundTo2(
      fSessions.reduce((acc, s) => acc + s.totalAmount, 0)
    );
    const totalPaymentsReceived = roundTo2(fPayments.reduce((acc, p) => acc + p.amount, 0));
    const openingBalance = roundTo2(farmer.openingBalance || 0);
    const currentBalance = roundTo2(
      openingBalance + totalIrrigationCharges - totalPaymentsReceived
    );

    const timestamps = [
      ...fSessions.map((s) => s.finishedAt),
      ...fPayments.map((p) => p.date),
    ];
    const lastActivityAt = timestamps.length > 0 ? Math.max(...timestamps) : null;

    return {
      farmer,
      totalRunningSeconds,
      totalIrrigationCharges,
      totalPaymentsReceived,
      openingBalance,
      currentBalance,
      sessionCount: fSessions.length,
      paymentCount: fPayments.length,
      lastActivityAt,
    };
  });
}
