/**
 * Client API — TanStack Query + fetch wrapper.
 * Gestion automatique des tokens, erreurs, retry.
 */

const API_BASE = import.meta.env.VITE_API_URL ?? '';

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
    options: RequestInit = {},
    retried = false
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

    if (
      response.status === 401 &&
      !retried &&
      !endpoint.startsWith('/api/auth/login') &&
      !endpoint.startsWith('/api/auth/refresh') &&
      !endpoint.startsWith('/api/auth/me')
    ) {
      const refreshRes = await fetch(`${this.baseUrl}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: deviceId ? { 'X-Device-ID': deviceId } : undefined
      });
      if (refreshRes.ok) {
        return this.request<T>(endpoint, options, true);
      }
    }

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
    return this.request<{ accessToken: string; user: any }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ login, password, deviceId })
    });
  }

  async refresh() {
    return this.request<{ accessToken: string }>('/api/auth/refresh', { method: 'POST' });
  }

  async logout() {
    return this.request('/api/auth/logout', { method: 'POST' });
  }

  async me() {
    return this.request<any>('/api/auth/me');
  }

  async unlock(login: string, password: string, deviceId?: string) {
    return this.request<{ accessToken: string; user: any }>('/api/auth/unlock', {
      method: 'POST',
      body: JSON.stringify({ login, password, deviceId })
    });
  }

  async changePassword(currentPassword: string, newPassword: string) {
    return this.request('/api/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ currentPassword, newPassword })
    });
  }

  async setupAdmin(data: { login: string; name: string; password: string }) {
    return this.request<{ recoveryCode: string; user?: any }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  }

  async recoverAdmin(recoveryCode: string, newPassword: string) {
    return this.request('/api/auth/recover-admin', {
      method: 'POST',
      body: JSON.stringify({ recoveryCode, newPassword })
    });
  }

  // ─── Users ───
  async getUsers(params?: { page?: number; pageSize?: number }) {
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any[]>(`/api/users${qs ? `?${qs}` : ''}`);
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
  async getProducts(params?: { categoryId?: string | number; supplierId?: string | number; active?: boolean; lowStock?: boolean; q?: string; page?: number; limit?: number }) {
    const clean = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== '')
    );
    const qs = new URLSearchParams(clean as Record<string, string>).toString();
    return this.request<any[]>(`/api/products${qs ? `?${qs}` : ''}`);
  }

  async getProduct(id: number | string) {
    return this.request<any>(`/api/products/${id}`);
  }

  async createProduct(data: any) {
    return this.request<any>('/api/products', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateProduct(id: number | string, data: any) {
    return this.request<any>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async adjustStock(id: number | string, data: any) {
    return this.request<any>(`/api/products/${id}/adjust`, { method: 'POST', body: JSON.stringify(data) });
  }

  async importProducts(data: any) {
    return this.request<any>('/api/products/import', { method: 'POST', body: JSON.stringify(data) });
  }

  // ─── Stock & Receptions ───
  async getStockInventory() {
    return this.request<any[]>('/api/stock/inventory');
  }

  async getLowStock() {
    return this.request<any[]>('/api/stock/low');
  }

  async getStockMovements(params?: { productId?: string | number; type?: string; page?: number; limit?: number }) {
    const clean = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== '')
    );
    const qs = new URLSearchParams(clean as Record<string, string>).toString();
    return this.request<any[]>(`/api/stock/movements${qs ? `?${qs}` : ''}`);
  }

  async inventory(data: any) {
    return this.request<any>('/api/stock/inventory', { method: 'POST', body: JSON.stringify(data) });
  }

  async createReception(data: any) {
    return this.request<any>('/api/receptions', { method: 'POST', body: JSON.stringify(data) });
  }

  // ─── Customers ───
  async getCustomers(params?: { q?: string; active?: boolean; debtor?: boolean; creditor?: boolean; page?: number; pageSize?: number }) {
    const clean = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== '')
    );
    const qs = new URLSearchParams(clean as Record<string, string>).toString();
    return this.request<any[]>(`/api/customers${qs ? `?${qs}` : ''}`);
  }

  async getCustomer(id: number | string) {
    return this.request<any>(`/api/customers/${id}`);
  }

  async getCustomerLedger(id: number | string, params?: { page?: number; pageSize?: number }) {
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any[]>(`/api/customers/${id}/ledger${qs ? `?${qs}` : ''}`);
  }

  async createCustomer(data: any) {
    return this.request<any>('/api/customers', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateCustomer(id: number | string, data: any) {
    return this.request<any>(`/api/customers/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async depositCustomer(id: number | string, data: any) {
    return this.request<any>(`/api/customers/${id}/deposit`, { method: 'POST', body: JSON.stringify(data) });
  }

  async withdrawCustomer(id: number | string, data: any) {
    return this.request<any>(`/api/customers/${id}/withdraw`, { method: 'POST', body: JSON.stringify(data) });
  }

  async reverseCustomerPayment(id: number | string, data: any) {
    return this.request<any>(`/api/customers/${id}/reverse`, { method: 'POST', body: JSON.stringify(data) });
  }

  async getCustomerStatement(id: number | string, date?: string) {
    return this.request<any>(`/api/customers/${id}/statement${date ? `?date=${date}` : ''}`);
  }

  // ─── Sales ───
  async getSales(params?: { from?: string; to?: string; userId?: number | string; status?: string; page?: number; pageSize?: number }) {
    const clean = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== '')
    );
    const qs = new URLSearchParams(clean as Record<string, string>).toString();
    return this.request<any[]>(`/api/sales${qs ? `?${qs}` : ''}`);
  }

  async getSale(id: number | string) {
    return this.request<any>(`/api/sales/${id}`);
  }

  async createSale(data: any) {
    return this.request<any>('/api/sales', { method: 'POST', body: JSON.stringify(data) });
  }

  async cancelSale(id: number | string, reason: string) {
    return this.request<any>(`/api/sales/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
  }

  // ─── Purchase Orders ───
  async getPurchaseOrders(params?: { status?: string; page?: number; pageSize?: number }) {
    const clean = Object.fromEntries(
      Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== '')
    );
    const qs = new URLSearchParams(clean as Record<string, string>).toString();
    return this.request<any[]>(`/api/purchase-orders${qs ? `?${qs}` : ''}`);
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
  async getExpenses(params?: { status?: string; categoryId?: number | string; from?: string; to?: string; page?: number; pageSize?: number }) {
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any[]>(`/api/expenses${qs ? `?${qs}` : ''}`);
  }

  async getExpense(id: number | string) {
    return this.request<any>(`/api/expenses/${id}`);
  }

  async createExpense(data: any) {
    return this.request<any>('/api/expenses', { method: 'POST', body: JSON.stringify(data) });
  }

  async updateExpense(id: number | string, data: any) {
    return this.request<any>(`/api/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
  }

  async validateExpense(id: number | string, status: 'validated' | 'rejected', rejectReason?: string) {
    return this.request<any>(`/api/expenses/${id}/${status}`, { method: 'POST', body: JSON.stringify({ rejectReason }) });
  }

  async getExpenseCategories() {
    return this.request<any[]>('/api/expense-categories');
  }

  // ─── Cash Closures ───
  async getClosurePreview(cashCounted?: string) {
    return this.request<any>(
      `/api/closures/preview${cashCounted ? `?cashCounted=${encodeURIComponent(cashCounted)}` : ''}`
    );
  }

  async closeCash(data: any) {
    return this.request<any>('/api/closures', { method: 'POST', body: JSON.stringify(data) });
  }

  async getClosures(params?: { page?: number; pageSize?: number }) {
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any[]>(`/api/closures${qs ? `?${qs}` : ''}`);
  }

  async reopenClosure(id: number | string, data: any) {
    return this.request<any>(`/api/closures/${id}/reopen`, { method: 'POST', body: JSON.stringify(data) });
  }

  async markClosureSeen(id: number | string) {
    return this.request<any>(`/api/closures/${id}/seen`, { method: 'POST' });
  }

  // ─── Accounting ───
  async getAccountingSummary(params?: { from?: string; to?: string }) {
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any>(`/api/accounting/summary${qs ? `?${qs}` : ''}`);
  }

  async getCashflow(params?: { from?: string; to?: string }) {
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any>(`/api/accounting/cashflow${qs ? `?${qs}` : ''}`);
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
    const entries = Object.entries(params || {})
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)] as [string, string]);
    const qs = new URLSearchParams(entries).toString();
    return this.request<any[]>(`/api/audit${qs ? `?${qs}` : ''}`);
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