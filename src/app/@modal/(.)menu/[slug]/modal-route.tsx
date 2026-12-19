"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Modal } from "@/components/ui/modal";
export function ModalRoute({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  return <Modal title={title} wide onClose={() => router.back()}>{children}</Modal>;
}
