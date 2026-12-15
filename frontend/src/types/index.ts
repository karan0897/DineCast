export type UserRole = 'student' | 'manager' | 'admin';
export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner';
export type IssueTag = 'taste' | 'hygiene' | 'quantity' | 'none';
export type SentimentLabel = 'positive' | 'neutral' | 'negative';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  messId: number | null;
  messName?: string | null;
  createdAt?: string;
}

export interface Mess {
  id: number;
  name: string;
  location: string;
  created_at?: string;
}

export interface Menu {
  id: number;
  messId: number;
  messName?: string;
  menuDate: string;
  mealType: MealType;
  items: string[];
  createdBy: number | null;
  createdAt: string;
}

export interface Feedback {
  id: number;
  messId: number;
  messName?: string;
  menuId: number | null;
  mealType?: MealType | null;
  menuDate?: string | null;
  userId: number | null;
  authorName?: string;
  isAnonymous: boolean;
  rating: number;
  issueTag: IssueTag;
  comment: string;
  sentimentLabel: SentimentLabel;
  sentimentConfidence: number;
  sentimentSource?: string;
  createdAt: string;
}

export interface FeedbackSummary {
  total: number;
  averageRating: number;
  sentimentCounts: Record<SentimentLabel, number>;
  issueCounts: Record<IssueTag, number>;
}

export interface TurnoutHistoryPoint {
  log_date: string;
  meal_type: MealType;
  actual_count: number;
  predicted_count: number | null;
}

export interface TurnoutForecast {
  messId: number;
  mealType: MealType;
  targetDate: string;
  predictedCount: number;
  method: 'ml_model' | 'fallback_average';
  source: 'ml_service' | 'fallback_sql';
  historicalAverage: number;
  history: TurnoutHistoryPoint[];
}

export interface WasteAudit {
  id: number;
  messId: number;
  auditDate: string;
  mealType: MealType;
  preparedPortions: number;
  leftoverKg: number;
  notes: string;
  loggedBy: number | null;
  loggedByName?: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  actorUserId: number | null;
  actorName: string;
  actorEmail: string | null;
  messId: number | null;
  messName: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface HealthStatus {
  status: string;
  database: string;
  mlService: {
    reachable: boolean;
    status: string;
    circuitBreaker: string;
  };
}
