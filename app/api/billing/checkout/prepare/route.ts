import { channelFromUserAgent } from "@/lib/runtime/appChannel";
import { recordOperationFailure, setObservationStage, withRequestObservation } from "@/lib/ops/requestObservation";
import { NextResponse } from "next/server";
import { getCurrentUserOrNull, isBillingHoldError } from "@/lib/billing/credits";
import { getCreditProduct } from "@/lib/billing/products";
import { prepareGroblePayment } from "@/lib/billing/paymentRepository";
import { isGrobleCheckoutEnabled } from "@/lib/supabase/config";

type PrepareBody = { productId?: string };

export async function POST(request: Request) {
  if (channelFromUserAgent(request.headers.get("user-agent")) === "android-play") {
    return NextResponse.json({ error: "앱에서는 이 기능을 사용할 수 없습니다.", reason: "app_channel_restricted" }, { status: 403 });
  }
  return withRequestObservation(request, "/api/billing/checkout/prepare", "billing.checkout", () => handleRequest(request));
}

async function handleRequest(request: Request) {
  const user = await getCurrentUserOrNull();
  if (!user) {
    return NextResponse.json({ error: "로그인이 필요합니다.", reason: "unauthenticated" }, { status: 401 });
  }
  if (!isGrobleCheckoutEnabled()) {
    return NextResponse.json(
      { error: "결제 기능을 준비하고 있습니다.", reason: "checkout_temporarily_disabled" },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as PrepareBody;
  const product = getCreditProduct(body.productId);
  if (!product) {
    return NextResponse.json({ error: "충전 상품을 선택해 주세요.", reason: "invalid_product" }, { status: 400 });
  }

  try {
    setObservationStage("reservation", "database");
    return NextResponse.json(await prepareGroblePayment({ userId: user.id, productId: product.id }));
  } catch (error) {
    if (isBillingHoldError(error)) {
      return NextResponse.json(
        { error: "환불 조정 중인 계정입니다.", reason: "billing_hold" },
        { status: 409 },
      );
    }
    recordOperationFailure("checkout_failed", 500);
    return NextResponse.json(
      { error: "결제 요청을 준비하지 못했습니다.", reason: "checkout_prepare_failed" },
      { status: 500 },
    );
  }
}
