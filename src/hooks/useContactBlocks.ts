import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { ContactSyncRule, Database } from "@/types/database";

export type ContactSyncBlock = Database["public"]["Tables"]["contact_sync_blocks"]["Row"] & {
  whatsapp_connections?: {
    label: string | null;
    meta_phone_number_id: string | null;
  } | null;
};

export type AddContactBlockInput = {
  whatsapp_connection_id?: string | null;
  sender_phone_normalized: string;
  sender_display_name?: string | null;
  reason?: string | null;
  blocked_until?: string | null;
  rule?: ContactSyncRule;
};

function normalizeWaId(raw: string): string {
  return raw.replace(/\D/g, "");
}

function isDuplicateBlockError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "23505") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("unique") || msg.includes("duplicate") || msg.includes("uq_contact_blocks");
}

interface UseContactBlocksResult {
  blocks: ContactSyncBlock[];
  isLoading: boolean;
  fetchBlocks: () => Promise<void>;
  addBlock: (input: AddContactBlockInput) => Promise<{ success: true } | { success: false; message: string }>;
  removeBlock: (blockId: string) => Promise<void>;
}

export function useContactBlocks(userId?: string): UseContactBlocksResult {
  const [blocks, setBlocks] = useState<ContactSyncBlock[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchBlocks = useCallback(async () => {
    if (!userId) {
      setBlocks([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("contact_sync_blocks")
        .select("*, whatsapp_connections(label, meta_phone_number_id)")
        .eq("user_id", userId)
        .eq("rule", "block")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setBlocks((data || []) as ContactSyncBlock[]);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  const addBlock = useCallback(
    async (input: AddContactBlockInput) => {
      if (!userId) {
        return { success: false as const, message: "Usuário não autenticado." };
      }

      const senderPhoneNormalized = normalizeWaId(input.sender_phone_normalized);
      if (senderPhoneNormalized.length < 8 || senderPhoneNormalized.length > 15) {
        return {
          success: false as const,
          message: "Informe um número válido (8 a 15 dígitos).",
        };
      }

      const { error } = await supabase.from("contact_sync_blocks").insert({
        user_id: userId,
        whatsapp_connection_id: input.whatsapp_connection_id ?? null,
        sender_phone_normalized: senderPhoneNormalized,
        sender_display_name: input.sender_display_name?.trim() || null,
        rule: input.rule ?? "block",
        reason: input.reason?.trim() || null,
        blocked_until: input.blocked_until ?? null,
        source: "manual",
        created_by: userId,
      });

      if (error) {
        if (isDuplicateBlockError(error)) {
          return {
            success: false as const,
            message: input.whatsapp_connection_id
              ? "Este número já está bloqueado para a conexão selecionada."
              : "Este número já está bloqueado em todas as conexões.",
          };
        }
        throw error;
      }

      await fetchBlocks();
      return { success: true as const };
    },
    [userId, fetchBlocks],
  );

  const removeBlock = useCallback(
    async (blockId: string) => {
      if (!userId) return;

      const { error } = await supabase
        .from("contact_sync_blocks")
        .delete()
        .eq("id", blockId)
        .eq("user_id", userId);

      if (error) throw error;
      await fetchBlocks();
    },
    [userId, fetchBlocks],
  );

  useEffect(() => {
    fetchBlocks();
  }, [fetchBlocks]);

  return {
    blocks,
    isLoading,
    fetchBlocks,
    addBlock,
    removeBlock,
  };
}
