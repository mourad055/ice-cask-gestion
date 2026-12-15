/**
 * Client API — TanStack Query + fetch wrapper.
 * Gestion automatique des tokens, erreurs, retry.
 */

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';

interface ApiResponse<T> {
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers
    };

    // Ajouter device ID
    const deviceId = localStorage.getItem('deviceId');
    if (deviceId) {
      (headers as Record<string, string>)['X-Device-ID'] = deviceId;
    }

    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include' // Important pour les cookies httpOnly
    });

    const data = await response.json().catch(() => ({})) as ApiResponse<T>;

    if (!response.ok) {
      const error = new Error(data.error?.message || `HTTP ${response.status}`);
      (error as any).code = data.error?.code || 'UNKNOWN_ERROR';
      (error as any).status = response.status;
      (error as any).details = data.error?.details;
      throw error;
    }

    return data;
  }

  // ─── Auth ───
  async login(login: string, password: string, deviceId?: string) {
    return this.request<{ accessToken: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ login, password, deviceId })
    });
  }

  async refresh() {
    return this.request<{ accessToken: string }>('/auth/refresh', { method: 'POST' });
  }

  async logout() {
    return this.request('/auth/logout', { method: 'POST' });
  }

  async me() {
    return this.request<any>('/auth/me');
  }

  async unlock(login: string, password: string, deviceId?: string) {
    return this.request<{ accessToken: string; user: any }>('/auth/unlock', {
      method: 'POST',
      body: JSON.stringify({ login, password, deviceId })
    });
  }

  async changePassword(currentPassword: string, newPassword: string) {
    return this.request('/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ currentPassword, newPassword })
    });
  }

  async setupAdmin(data: { login: string; name: string; password: string }) {
    return this.request('/auth/setup', { method: 'POST', body: JSON.stringify(data) });
  }

  async recoverAdmin(recoveryCode: string, newPassword: string) {
    return this.request('/auth/recover-admin', {
      method: 'POST',
      body: JSON.stringify({ recoveryCode, newPassword })
    });
  }

  // ─── Users ───
  async getUsers(params?: { page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/users?${qs}`);
  }

  async createUser(data: any) {
    return this.request<any>('/api/users', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateUser(id: number, data: any) {
    return this.request<any>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async resetUserPassword(id: number, newPassword?: string) {
    return this.request(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword })
    });
  }

  // ─── Settings ───
  async getSettings() {
    return this.request<Record<string, any>>('/api/settings');
  }

  async updateSettings(data: Record<string, any>) {
    return this.request('/api/settings', { method: 'PATCH', body: JSON.stringify(data) });
  }

  // ─── Categories ───
  async getCategories() {
    return this.request<any[]>('/api/categories');
  }

  async createCategory(data: any) {
    return this.request<any>('/api/categories', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateCategory(id: number, data: any) {
    return this.request<any>(`/api/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  // ─── Suppliers ───
  async getSuppliers() {
    return this.request<any[]>('/api/suppliers');
  }

  async createSupplier(data: any) {
    return this.request<any>('/api/suppliers', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateSupplier(id: number, data: any) {
    return this.request<any>(`/api/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  // ─── Products ───
  async getProducts(params?: { categoryId?: number; active?: boolean; q?: string; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/products?${qs}`);
  }

  async getProduct(id: number) {
    return this.request<any>(`/api/products/${id}`);
  }

  async getProductMovements(id: number) {
    return this.request<any[]>(`/api/products/${id}/movements`);
  }

  async createProduct(data: any) {
    return this.request<any>('/api/products', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateProduct(id: number, data: any) {
    return this.request<any>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async adjustStock(id: number, data: any) {
    return this.request<any>(`/api/products/${id}/adjust`, { method: 'POST', body: JSON.stringify(data) });
  }

  async inventory(data: any) {
    return this.request<any>('/api/products/inventory', { method: 'POST', body: JSON.stringify(data) });
  }

  async importProducts(data: any) {
    return this.request<any>('/api/products/import', { method: 'POST', body: JSON.stringify(data) });
  }

  // ─── Customers ───
  async getCustomers(params?: { q?: string; active?: boolean; debtor?: boolean; creditor?: boolean; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/customers?${qs}`);
  }

  async getCustomer(id: number) {
    return this.request<any>(`/api/customers/${id}`);
  }

  async getCustomerLedger(id: number, params?: { page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/customers/${id}/ledger?${qs}`);
  }

  async createCustomer(data: any) {
    return this.request<any>('/api/customers', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateCustomer(id: number, data: any) {
    return this.request<any>(`/api/customers/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async depositCustomer(id: number, data: any) {
    return this.request<any>(`/api/customers/${id}/deposit`, { method: 'POST', body: JSON.stringify(data) });
  }

  async withdrawCustomer(id: number, data: any) {
    return this.request<any>(`/api/customers/${id}/withdraw`, { method: 'POST', body: JSON.stringify(data) });
  }

  async reverseCustomerPayment(id: number, data: any) {
    return this.request<any>(`/api/customers/${id}/reverse`, { method: 'POST', body: JSON.stringify(data) });
  }

  async getCustomerStatement(id: number, date: string) {
    return this.request<any>(`/api/customers/${id}/statement?date=${date}`);
  }

  // ─── Sales ───
  async getSales(params?: { from?: string; to?: string; userId?: number; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/sales?${qs}`);
  }

  async getSale(id: number) {
    return this.request<any>(`/api/sales/${id}`);
  }

  async createSale(data: any) {
    return this.request<any>('/api/sales', { method: 'POST', body: JSON.stringify(data) });
  }

  async cancelSale(id: number, reason: string) {
    return this.request<any>(`/api/sales/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
  }

  // ─── Purchase Orders ───
  async getPurchaseOrders(params?: { status?: string; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/purchase-orders?${qs}`);
  }

  async getPurchaseOrder(id: number) {
    return this.request<any>(`/api/purchase-orders/${id}`);
  }

  async createPurchaseOrder(data: any) {
    return this.request<any>('/api/purchase-orders', { method: 'POST', body: JSON.stringify(data) });
  }

  async updatePurchaseOrder(id: number, data: any) {
    return this.request<any>(`/api/purchase-orders/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async orderPurchaseOrder(id: number) {
    return this.request<any>(`/api/purchase-orders/${id}/order`, { method: 'POST' });
  }

  async receivePurchaseOrder(id: number, data: any) {
    return this.request<any>(`/api/purchase-orders/${id}/receive`, { method: 'POST', body: JSON.stringify(data) });
  }

  async payPurchaseOrder(id: number, data: any) {
    return this.request<any>(`/api/purchase-orders/${id}/pay`, { method: 'POST', body: JSON.stringify(data) });
  }

  async cancelPurchaseOrder(id: number) {
    return this.request<any>(`/api/purchase-orders/${id}/cancel`, { method: 'POST' });
  }

  async getReorderSuggestions() {
    return this.request<any[]>('/api/reorder-suggestions');
  }

  // ─── Expenses ───
  async getExpenses(params?: { status?: string; categoryId?: number; from?: string; to?: string; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/expenses?${qs}`);
  }

  async getExpense(id: number) {
    return this.request<any>(`/api/expenses/${id}`);
  }

  async createExpense(data: any) {
    return this.request<any>('/api/expenses', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateExpense(id: number, data: any) {
    return this.request<any>(`/api/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async validateExpense(id: number, status: 'validated' | 'rejected', rejectReason?: string) {
    return this.request<any>(`/api/expenses/${id}/${status}`, { method: 'POST', body: JSON.stringify({ rejectReason }) });
  }

  async getExpenseCategories() {
    return this.request<any[]>('/api/expense-categories');
  }

  // ─── Cash Closures ───
  async getClosurePreview() {
    return this.request<any>('/api/closures/preview');
  }

  async closeCash(data: any) {
    return this.request<any>('/api/closures', { method: 'POST', body: JSON.stringify(data) });
  }

  async getClosures(params?: { page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/closures?${qs}`);
  }

  async reopenClosure(id: number, data: any) {
    return this.request<any>(`/api/closures/${id}/reopen`, { method: 'POST', body: JSON.stringify(data) });
  }

  async markClosureSeen(id: number) {
    return this.request<any>(`/api/closures/${id}/seen`, { method: 'POST' });
  }

  // ─── Accounting ───
  async getAccountingSummary(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any>(`/api/accounting/summary?${qs}`);
  }

  async getCashflow(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any>(`/api/accounting/cashflow?${qs}`);
  }

  async getLedger(params?: { from?: string; to?: string; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/accounting/ledger?${qs}`);
  }

  async exportExcel(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams(params as any).toString();
    const response = await fetch(`${this.baseUrl}/api/exports/xlsx?${qs}`, {
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Export failed');
    return response.blob();
  }

  // ─── Dashboard ───
  async getDashboard() {
    return this.request<any>('/api/dashboard');
  }

  // ─── Audit ───
  async getAuditLogs(params?: { from?: string; to?: string; userId?: number; kind?: string; q?: string; hideNav?: boolean; page?: number; pageSize?: number }) {
    const qs = new URLSearchParams(params as any).toString();
    return this.request<any[]>(`/api/audit?${qs}`);
  }

  // ─── Backup / Restore ───
  async getBackup() {
    const response = await fetch(`${this.baseUrl}/api/backup`, { credentials: 'include' });
    if (!response.ok) throw new Error('Backup failed');
    return response.blob();
  }

  async restoreBackup(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(`${this.baseUrl}/api/restore`, {
      method: 'POST',
      body: formData,
      credentials: 'include'
    });
    if (!response.ok) throw new Error('Restore failed');
    return response.json();
  }

  // ─── Health ───
  async health() {
    return this.request<any>('/api/health');
  }
}

export const api = new ApiClient(API_BASE);