import { mobileReward } from "@/lib/ads/rewards";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return mobileReward((await params).id);
}
