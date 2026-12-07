export type TabId = 'dashboard' | 'timer' | 'farmers' | 'service' | 'reports';

export interface Farmer {
  id: string;
  name: string;
  village: string;
  fieldId: string;
  landGunta: number;
  hourlyRate: number;
  openingBalance: number;
  phone?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TimerSegment {
  startedAt: number;
  stoppedAt: number | null;
}

export interface ActiveSession {
  id: string;
  farmerId: string;
  farmerName: string;
  village: string;
  fieldId: string;
  hourlyRate: number;
  createdAt: number;
  status: 'running' | 'paused';
  segments: TimerSegment[];
  notes: string;
}

export interface IrrigationSession {
  id: string;
  farmerId: string;
  farmerName: string;
  village: string;
  fieldId: string;
  hourlyRate: number;
  startedAt: number;
  finishedAt: number;
  segments: TimerSegment[];
  totalRunningSeconds: number;
  totalPausedSeconds: number;
  totalAmount: number;
  notes: string;
}

export type PaymentMethod = 'cash' | 'upi' | 'bank';

export interface PaymentRecord {
  id: string;
  farmerId: string;
  farmerName: string;
  amount: number;
  date: number;
  method: PaymentMethod;
  note: string;
  sessionId?: string;
}

export interface ServiceRecord {
  id: string;
  date: number;
  engineHoursAtService: number;
  workDone: string;
  cost: number;
  notes: string;
}

export interface AppSettings {
  serviceIntervalHours: 100 | 150;
  initialEngineHoursOffset: number;
  lastServiceEngineHours: number;
  seeded: boolean;
  operatorName: string;
}

export interface AppStateData {
  farmers: Farmer[];
  sessions: IrrigationSession[];
  payments: PaymentRecord[];
  services: ServiceRecord[];
  settings: AppSettings;
  activeSession: ActiveSession | null;
}

export interface BackupPayload {
  app: 'PumpSet Manager';
  schemaVersion: 1;
  exportedAt: number;
  data: AppStateData;
}

export interface FarmerLedgerSummary {
  farmer: Farmer;
  totalRunningSeconds: number;
  totalIrrigationCharges: number;
  totalPaymentsReceived: number;
  openingBalance: number;
  currentBalance: number;
  sessionCount: number;
  paymentCount: number;
  lastActivityAt: number | null;
}
