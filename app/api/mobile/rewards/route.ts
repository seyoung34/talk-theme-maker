import { mobileReward } from "@/lib/ads/rewards";

export async function POST() {
  return mobileReward();
}
