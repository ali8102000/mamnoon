import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

export interface FriendStatus {
  friend_id: string;
  status: "available" | "on_job" | "inactive" | "not_provider" | "not_friend";
  full_name: string | null;
  avatar_url: string | null;
}

export interface FriendStatusesPage {
  friends: FriendStatus[];
  total: number;
  hasMore: boolean;
}

export const getFriendsStatuses = async ({ data }: { data?: { offset?: number } } = {}): Promise<FriendStatusesPage> => {
  const { data: result, error } = await supabase.functions.invoke("friends-proxy", {
    body: { action: "statuses", limit: 20, offset: data?.offset ?? 0 },
  });
  if (error || result?.error) return { friends: [], total: 0, hasMore: false };
  return {
    friends: (result?.friends ?? []) as FriendStatus[],
    total: Number(result?.total ?? 0),
    hasMore: result?.hasMore === true,
  };
};

export const searchProfileByPhone = async ({ data }: { data: { phone: string } }) => {
  const input = z.object({ phone: z.string().trim().min(1).max(50) }).parse(data);
  const { data: result, error } = await supabase.functions.invoke("friends-proxy", {
    body: { action: "search_by_phone", phone: input.phone },
  });
  if (error || result?.error) return [];
  return result?.profiles ?? [];
};
