"use client";

import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { buildQuery } from "@/utils";

/** Downloads a list as CSV or Excel, with the filters the page is using. */
export function ExportMenu({ dataset, filters = {} }: { dataset: string; filters?: Record<string, string | null | undefined> }) {
  const href = (format?: "xlsx") => `/api/export/${dataset}${buildQuery({ ...filters, format })}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary"><Download /> Export</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem asChild icon={<FileText />}><a href={href()}>CSV file</a></DropdownMenuItem>
        <DropdownMenuItem asChild icon={<FileSpreadsheet />}><a href={href("xlsx")}>Excel workbook</a></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
