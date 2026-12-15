-- CreateTable
CREATE TABLE `User` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `login` VARCHAR(50) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `role` ENUM('admin', 'gestionnaire', 'stock', 'comptable', 'vendeur') NOT NULL DEFAULT 'vendeur',
    `passwordHash` VARCHAR(255) NOT NULL,
    `recoveryHash` VARCHAR(255) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `failedCount` INTEGER NOT NULL DEFAULT 0,
    `lockedUntil` DATETIME(3) NULL,
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_login_key`(`login`),
    INDEX `User_role_idx`(`role`),
    INDEX `User_active_idx`(`active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RefreshToken` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `userId` BIGINT NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `deviceId` CHAR(36) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `RefreshToken_tokenHash_key`(`tokenHash`),
    INDEX `RefreshToken_userId_idx`(`userId`),
    INDEX `RefreshToken_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Settings` (
    `key` VARCHAR(60) NOT NULL,
    `value` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Category` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(80) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Category_name_key`(`name`),
    INDEX `Category_sort_idx`(`sort`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Supplier` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(40) NULL,
    `note` VARCHAR(255) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Supplier_name_key`(`name`),
    INDEX `Supplier_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Product` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(160) NOT NULL,
    `categoryId` BIGINT NOT NULL,
    `supplierId` BIGINT NULL,
    `barcode` VARCHAR(64) NULL,
    `country` CHAR(3) NULL,
    `unitLabel` VARCHAR(20) NOT NULL DEFAULT 'Btl',
    `packSize` INTEGER NOT NULL DEFAULT 1,
    `price` BIGINT NOT NULL DEFAULT 0,
    `pricePack` BIGINT NULL,
    `refCost` BIGINT NOT NULL DEFAULT 0,
    `avgCost` BIGINT NOT NULL DEFAULT 0,
    `minStock` INTEGER NULL,
    `note` VARCHAR(255) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `legacyId` VARCHAR(20) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Product_barcode_key`(`barcode`),
    UNIQUE INDEX `Product_legacyId_key`(`legacyId`),
    INDEX `Product_name_idx`(`name`),
    INDEX `Product_categoryId_idx`(`categoryId`),
    INDEX `Product_supplierId_idx`(`supplierId`),
    INDEX `Product_barcode_idx`(`barcode`),
    INDEX `Product_active_idx`(`active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockMovement` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `productId` BIGINT NOT NULL,
    `type` ENUM('initial', 'reception', 'sale', 'sale_cancel', 'adjustment') NOT NULL,
    `reason` ENUM('casse', 'offert', 'vol', 'inventaire', 'retour', 'correction') NULL,
    `qty` INTEGER NOT NULL,
    `unitCost` BIGINT NOT NULL DEFAULT 0,
    `refType` VARCHAR(20) NULL,
    `refId` BIGINT NULL,
    `note` VARCHAR(255) NULL,
    `userId` BIGINT NOT NULL,
    `deviceId` CHAR(36) NULL,
    `clientUuid` CHAR(36) NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `StockMovement_clientUuid_key`(`clientUuid`),
    INDEX `StockMovement_productId_occurredAt_idx`(`productId`, `occurredAt`),
    INDEX `StockMovement_type_occurredAt_idx`(`type`, `occurredAt`),
    INDEX `StockMovement_clientUuid_idx`(`clientUuid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Customer` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `phone` VARCHAR(40) NULL,
    `note` VARCHAR(255) NULL,
    `cardCode` VARCHAR(20) NOT NULL,
    `discountPct` DECIMAL(4, 1) NOT NULL DEFAULT 0,
    `overdraftLimit` BIGINT NOT NULL DEFAULT 0,
    `bonusEnabled` BOOLEAN NOT NULL DEFAULT true,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdBy` BIGINT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Customer_cardCode_key`(`cardCode`),
    INDEX `Customer_cardCode_idx`(`cardCode`),
    INDEX `Customer_name_idx`(`name`),
    INDEX `Customer_active_idx`(`active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerLedger` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `customerId` BIGINT NOT NULL,
    `type` ENUM('deposit', 'withdrawal', 'account_sale', 'loyalty_bonus', 'sale_cancel', 'reversal') NOT NULL,
    `amount` BIGINT NOT NULL,
    `method` ENUM('cash', 'momo', 'om', 'bank', 'account') NULL,
    `saleId` BIGINT NULL,
    `reversesId` BIGINT NULL,
    `note` VARCHAR(255) NULL,
    `userId` BIGINT NOT NULL,
    `deviceId` CHAR(36) NULL,
    `clientUuid` CHAR(36) NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CustomerLedger_clientUuid_key`(`clientUuid`),
    INDEX `CustomerLedger_customerId_occurredAt_idx`(`customerId`, `occurredAt`),
    INDEX `CustomerLedger_clientUuid_idx`(`clientUuid`),
    INDEX `CustomerLedger_saleId_idx`(`saleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Sale` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `number` VARCHAR(30) NOT NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `subtotal` BIGINT NOT NULL,
    `customerDiscountPct` DECIMAL(4, 1) NOT NULL DEFAULT 0,
    `customerDiscount` BIGINT NOT NULL DEFAULT 0,
    `extraDiscount` BIGINT NOT NULL DEFAULT 0,
    `total` BIGINT NOT NULL,
    `method` ENUM('cash', 'momo', 'om', 'bank', 'account') NOT NULL,
    `customerId` BIGINT NULL,
    `bonus` BIGINT NOT NULL DEFAULT 0,
    `cashReceived` BIGINT NOT NULL DEFAULT 0,
    `changeGiven` BIGINT NOT NULL DEFAULT 0,
    `status` ENUM('ok', 'cancelled') NOT NULL DEFAULT 'ok',
    `cancelledAt` DATETIME(3) NULL,
    `cancelledBy` BIGINT NULL,
    `cancelReason` VARCHAR(255) NULL,
    `userId` BIGINT NOT NULL,
    `deviceId` CHAR(36) NULL,
    `clientUuid` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Sale_number_key`(`number`),
    UNIQUE INDEX `Sale_clientUuid_key`(`clientUuid`),
    INDEX `Sale_occurredAt_idx`(`occurredAt`),
    INDEX `Sale_userId_occurredAt_idx`(`userId`, `occurredAt`),
    INDEX `Sale_customerId_idx`(`customerId`),
    INDEX `Sale_clientUuid_idx`(`clientUuid`),
    INDEX `Sale_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SaleLine` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `saleId` BIGINT NOT NULL,
    `productId` BIGINT NOT NULL,
    `nameSnapshot` VARCHAR(160) NOT NULL,
    `soldAs` ENUM('unit', 'pack') NOT NULL DEFAULT 'unit',
    `unitsPer` INTEGER NOT NULL DEFAULT 1,
    `qty` INTEGER NOT NULL,
    `unitPrice` BIGINT NOT NULL,
    `unitCost` BIGINT NOT NULL,

    INDEX `SaleLine_saleId_idx`(`saleId`),
    INDEX `SaleLine_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PurchaseOrder` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `number` VARCHAR(30) NOT NULL,
    `supplierId` BIGINT NULL,
    `supplierName` VARCHAR(120) NULL,
    `orderDate` DATE NOT NULL,
    `reference` VARCHAR(120) NULL,
    `note` VARCHAR(255) NULL,
    `status` ENUM('draft', 'ordered', 'cancelled') NOT NULL DEFAULT 'draft',
    `createdBy` BIGINT NOT NULL,
    `clientUuid` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PurchaseOrder_number_key`(`number`),
    UNIQUE INDEX `PurchaseOrder_clientUuid_key`(`clientUuid`),
    INDEX `PurchaseOrder_supplierId_idx`(`supplierId`),
    INDEX `PurchaseOrder_orderDate_idx`(`orderDate`),
    INDEX `PurchaseOrder_status_idx`(`status`),
    INDEX `PurchaseOrder_clientUuid_idx`(`clientUuid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PurchaseOrderLine` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `poId` BIGINT NOT NULL,
    `productId` BIGINT NOT NULL,
    `qtyOrdered` INTEGER NOT NULL,
    `qtyReceived` INTEGER NOT NULL DEFAULT 0,
    `unitCost` BIGINT NOT NULL,

    INDEX `PurchaseOrderLine_poId_idx`(`poId`),
    INDEX `PurchaseOrderLine_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `POReception` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `poId` BIGINT NOT NULL,
    `receivedAt` DATETIME(3) NOT NULL,
    `userId` BIGINT NOT NULL,

    INDEX `POReception_poId_idx`(`poId`),
    INDEX `POReception_receivedAt_idx`(`receivedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `POReceptionItem` (
    `receptionId` BIGINT NOT NULL,
    `lineId` BIGINT NOT NULL,
    `qty` INTEGER NOT NULL,

    PRIMARY KEY (`receptionId`, `lineId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SupplierPayment` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `poId` BIGINT NOT NULL,
    `amount` BIGINT NOT NULL,
    `method` ENUM('cash', 'momo', 'om', 'bank', 'account') NOT NULL,
    `paidAt` DATETIME(3) NOT NULL,
    `userId` BIGINT NOT NULL,

    INDEX `SupplierPayment_poId_idx`(`poId`),
    INDEX `SupplierPayment_paidAt_idx`(`paidAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExpenseCategory` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(80) NOT NULL,
    `accountCode` VARCHAR(10) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `ExpenseCategory_label_key`(`label`),
    INDEX `ExpenseCategory_label_idx`(`label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Expense` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `expenseDate` DATE NOT NULL,
    `categoryId` BIGINT NOT NULL,
    `label` VARCHAR(200) NULL,
    `beneficiary` VARCHAR(120) NULL,
    `reference` VARCHAR(60) NULL,
    `amount` BIGINT NOT NULL,
    `method` ENUM('cash', 'momo', 'om', 'bank', 'account') NOT NULL,
    `status` ENUM('pending', 'validated', 'rejected') NOT NULL DEFAULT 'pending',
    `createdBy` BIGINT NOT NULL,
    `validatedBy` BIGINT NULL,
    `validatedAt` DATETIME(3) NULL,
    `rejectReason` VARCHAR(255) NULL,
    `rejectionSeenBy` JSON NULL,
    `clientUuid` CHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Expense_clientUuid_key`(`clientUuid`),
    INDEX `Expense_expenseDate_idx`(`expenseDate`),
    INDEX `Expense_categoryId_idx`(`categoryId`),
    INDEX `Expense_status_idx`(`status`),
    INDEX `Expense_createdBy_idx`(`createdBy`),
    INDEX `Expense_clientUuid_idx`(`clientUuid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CashClosure` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `number` VARCHAR(40) NOT NULL,
    `seq` INTEGER NOT NULL,
    `userId` BIGINT NOT NULL,
    `periodFrom` DATETIME(3) NULL,
    `periodTo` DATETIME(3) NOT NULL,
    `ticketsCount` INTEGER NOT NULL,
    `revenue` BIGINT NOT NULL,
    `byMethod` JSON NOT NULL,
    `depositsByMethod` JSON NOT NULL,
    `depositsTotal` BIGINT NOT NULL,
    `customerDiscounts` BIGINT NOT NULL,
    `extraDiscounts` BIGINT NOT NULL,
    `bonusTotal` BIGINT NOT NULL,
    `cancelledCount` INTEGER NOT NULL,
    `cancelledAmount` BIGINT NOT NULL,
    `topProducts` JSON NOT NULL,
    `tickets` JSON NOT NULL,
    `floatAmount` BIGINT NOT NULL,
    `cashExpected` BIGINT NOT NULL,
    `cashCounted` BIGINT NOT NULL,
    `variance` BIGINT NOT NULL,
    `note` VARCHAR(255) NULL,
    `seenBy` JSON NULL,
    `reopenedAt` DATETIME(3) NULL,
    `reopenedBy` BIGINT NULL,
    `reopenReason` VARCHAR(255) NULL,
    `clientUuid` CHAR(36) NULL,
    `closedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CashClosure_number_key`(`number`),
    UNIQUE INDEX `CashClosure_clientUuid_key`(`clientUuid`),
    INDEX `CashClosure_userId_idx`(`userId`),
    INDEX `CashClosure_closedAt_idx`(`closedAt`),
    INDEX `CashClosure_reopenedAt_idx`(`reopenedAt`),
    INDEX `CashClosure_clientUuid_idx`(`clientUuid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `userId` BIGINT NULL,
    `userName` VARCHAR(120) NULL,
    `role` VARCHAR(20) NULL,
    `deviceId` CHAR(36) NULL,
    `deviceLabel` VARCHAR(120) NULL,
    `kind` ENUM('create', 'update', 'delete', 'login', 'login_fail', 'lock', 'unlock', 'reject_sale', 'reopen', 'doc', 'nav', 'cart', 'setting') NOT NULL,
    `entity` VARCHAR(40) NULL,
    `entityId` BIGINT NULL,
    `message` VARCHAR(500) NOT NULL,
    `changes` JSON NULL,

    INDEX `AuditLog_at_idx`(`at`),
    INDEX `AuditLog_userId_at_idx`(`userId`, `at`),
    INDEX `AuditLog_kind_at_idx`(`kind`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `RefreshToken` ADD CONSTRAINT `RefreshToken_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Customer` ADD CONSTRAINT `Customer_createdBy_fkey` FOREIGN KEY (`createdBy`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLedger` ADD CONSTRAINT `CustomerLedger_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLedger` ADD CONSTRAINT `CustomerLedger_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `Sale`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLedger` ADD CONSTRAINT `CustomerLedger_reversesId_fkey` FOREIGN KEY (`reversesId`) REFERENCES `CustomerLedger`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerLedger` ADD CONSTRAINT `CustomerLedger_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `Sale`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PurchaseOrder` ADD CONSTRAINT `PurchaseOrder_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PurchaseOrder` ADD CONSTRAINT `PurchaseOrder_createdBy_fkey` FOREIGN KEY (`createdBy`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PurchaseOrderLine` ADD CONSTRAINT `PurchaseOrderLine_poId_fkey` FOREIGN KEY (`poId`) REFERENCES `PurchaseOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PurchaseOrderLine` ADD CONSTRAINT `PurchaseOrderLine_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `POReception` ADD CONSTRAINT `POReception_poId_fkey` FOREIGN KEY (`poId`) REFERENCES `PurchaseOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `POReception` ADD CONSTRAINT `POReception_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `POReceptionItem` ADD CONSTRAINT `POReceptionItem_receptionId_fkey` FOREIGN KEY (`receptionId`) REFERENCES `POReception`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `POReceptionItem` ADD CONSTRAINT `POReceptionItem_lineId_fkey` FOREIGN KEY (`lineId`) REFERENCES `PurchaseOrderLine`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupplierPayment` ADD CONSTRAINT `SupplierPayment_poId_fkey` FOREIGN KEY (`poId`) REFERENCES `PurchaseOrder`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupplierPayment` ADD CONSTRAINT `SupplierPayment_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `ExpenseCategory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_createdBy_fkey` FOREIGN KEY (`createdBy`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_validatedBy_fkey` FOREIGN KEY (`validatedBy`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CashClosure` ADD CONSTRAINT `CashClosure_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
