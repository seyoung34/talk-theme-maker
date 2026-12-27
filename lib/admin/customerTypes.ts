/** `/admin/customers` 읽기 전용 화면의 응답 계약. 서버 조회와 클라이언트가 함께 쓴다. */
export type AdminCustomerMatch = { userId: string; email: string; createdAt: string };

export type AdminCustomerSearch = { customers: AdminCustomerMatch[]; truncated: boolean };

export type AdminRefundReview = {
  id: string;
  userId: string;
  email: string | null;
  orderId: string;
  provider: string;
  amount: number;
  refundAmount: number;
  credits: number;
  status: string;
  refundedAt: string | null;
  updatedAt: string;
};

export type AdminRefundReviewList = { reviews: AdminRefundReview[]; total: number };

export type AdminCustomerDetail = {
  profile: { userId: string; email: string; provider: string | null; createdAt: string };
  balance: { balance: number; billingHold: boolean; billingHoldReason: string | null };
  ledger: { id: string; amount: number; type: string; reason: string; createdAt: string }[];
  payments: {
    id: string;
    orderId: string;
    provider: string;
    amount: number;
    currency: string;
    credits: number;
    status: string;
    /** Play 결제는 결제 행 대신 회수하지 못한 크레딧으로 검토 여부가 갈린다. */
    refundStatus: string;
    refundAmount: number;
    createdAt: string | null;
  }[];
  generationJobs: {
    id: string;
    kind: string;
    status: string;
    creditCost: number;
    isFreeRevision: boolean;
    errorCode: string | null;
    createdAt: string;
  }[];
  exportJobs: {
    id: string;
    platform: string;
    status: string;
    stage: string | null;
    creditCost: number;
    errorCode: string | null;
    createdAt: string;
  }[];
  inquiries: { id: string; category: string; title: string; status: string; createdAt: string }[];
};
