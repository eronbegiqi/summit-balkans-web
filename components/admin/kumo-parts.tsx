'use client';

/**
 * Kumo's compound parts (Sidebar.Provider, Table.Row…) are properties of client
 * components, so server components can't reach them through the client boundary.
 * Server components import the parts they need from here instead.
 */
import { LayerCard, Sidebar, Table } from '@cloudflare/kumo';

export const SidebarProvider = Sidebar.Provider;
export const SidebarTrigger = Sidebar.Trigger;

export const LayerCardPrimary = LayerCard.Primary;
export const LayerCardSecondary = LayerCard.Secondary;

export const TableHeader = Table.Header;
export const TableBody = Table.Body;
export const TableRow = Table.Row;
export const TableHead = Table.Head;
export const TableCell = Table.Cell;
