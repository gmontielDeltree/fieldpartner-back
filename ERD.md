```mermaid
erDiagram

        CropType {
            TUBER TUBER
GRAMINEAE GRAMINEAE
TEXTILE TEXTILE
LEGUME LEGUME
OILSEED OILSEED
INDUSTRIAL INDUSTRIAL
CEREAL CEREAL
        }
    


        Labor {
            PREPARATION PREPARATION
SOWING SOWING
APPLICATION APPLICATION
UPROOTING UPROOTING
HARVEST HARVEST
        }
    


        AccountCategory {
            A A
B B
C C
        }
    


        AccountStatus {
            ACTIVE ACTIVE
INACTIVE INACTIVE
SUSPENDED SUSPENDED
PENDING PENDING
CANCELLED CANCELLED
        }
    


        LicenceAssignmentStatus {
            ASSIGNED ASSIGNED
RELEASED RELEASED
        }
    


        LicenceStatus {
            ACTIVE ACTIVE
INACTIVE INACTIVE
EXPIRED EXPIRED
SUSPENDED SUSPENDED
        }
    


        UserState {
            ACTIVE ACTIVE
INACTIVE INACTIVE
SUSPENDED SUSPENDED
PENDING PENDING
CANCELLED CANCELLED
        }
    


        UserRole {
            GENERAL_ADMIN GENERAL_ADMIN
ADMIN ADMIN
USER USER
        }
    


        CampaignState {
            ACTIVE ACTIVE
INACTIVE INACTIVE
CLOSED CLOSED
        }
    


        StockItemType {
            SUPPLY SUPPLY
CROP CROP
        }
    


        StockSumType {
            BOTH BOTH
ADD ADD
SUBTRACT SUBTRACT
        }
    


        WithdrawalOrderType {
            MANUAL MANUAL
AUTOMATIC AUTOMATIC
        }
    


        WithdrawalState {
            PARTIAL PARTIAL
PENDING PENDING
COMPLETED COMPLETED
        }
    


        EntityType {
            PHYSICAL PHYSICAL
LEGAL LEGAL
        }
    


        NumeratorType {
            CLIENT CLIENT
WORK_ORDER WORK_ORDER
PURCHASE_ORDER PURCHASE_ORDER
CEREAL_SALE_CONTRACT CEREAL_SALE_CONTRACT
        }
    


        DeviceStatus {
            ACTIVE ACTIVE
INACTIVE INACTIVE
        }
    


        InOutDirection {
            IN IN
OUT OUT
        }
    


        FuelType {
            DIESEL DIESEL
GASOLINE GASOLINE
ALCOHOL ALCOHOL
ELECTRIC ELECTRIC
        }
    


        CurrencyCode {
            ARS ARS
USD USD
BRL BRL
CLP CLP
EUR EUR
        }
    


        MenuType {
            SIDEBAR SIDEBAR
NAVBAR NAVBAR
MODAL MODAL
        }
    


        DeviceAvailability {
            ACTIVE ACTIVE
INACTIVE INACTIVE
        }
    


        LicenceSeatStatus {
            ASSIGNED ASSIGNED
RELEASED RELEASED
        }
    


        TransportDocumentStatus {
            GENERATED GENERATED
ISSUED ISSUED
DELIVERED DELIVERED
        }
    


        ActivityType {
            PREPARATION PREPARATION
SOWING SOWING
APPLICATION APPLICATION
HARVEST HARVEST
OTHER OTHER
        }
    


        ActivityStatus {
            PLANNED PLANNED
SCHEDULED SCHEDULED
EXECUTED EXECUTED
        }
    


        CurrencyOperation {
            MULTIPLY MULTIPLY
DIVIDE DIVIDE
        }
    


        FieldNoteFileKind {
            PHOTO PHOTO
AUDIO AUDIO
        }
    
  "countries" {
    String id "🗝️"
    String code 
    String descriptionES 
    String descriptionPT 
    String descriptionEN 
    String language 
    String currency 
    String taxKey 
    String taxKeyFormat 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "zip_codes" {
    Int id "🗝️"
    String code 
    String locality 
    String state 
    String countryCode 
    }
  

  "input_types" {
    Int id "🗝️"
    String code 
    String descriptionES 
    String descriptionEN 
    String descriptionPT 
    Boolean phytosanitary 
    Boolean isCrop 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "categories" {
    String id "🗝️"
    String categoryType 
    String descriptionES 
    String descriptionPT 
    String descriptionEN 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "entity_categories" {
    String id "🗝️"
    String code 
    String descriptionES 
    String descriptionPT 
    String descriptionEN 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "crops" {
    String id "🗝️"
    String descriptionES 
    String descriptionPT "❓"
    String descriptionEN "❓"
    CropType cropType 
    String variety "❓"
    Labor labors 
    Boolean prepared 
    Boolean sowing 
    Boolean application 
    Boolean germination 
    Boolean harvest 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "movement_types" {
    String id "🗝️"
    String name 
    String conceptES 
    String conceptPT "❓"
    String conceptEN "❓"
    String description "❓"
    String typeMovement "❓"
    Boolean manual 
    StockSumType stockSum 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "cost_expenses" {
    String id "🗝️"
    String costCode 
    String costCenter 
    String description 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "device_types" {
    String id "🗝️"
    String model 
    String description "❓"
    String family 
    String subFamily 
    DeviceStatus status 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "vehicle_types" {
    String id "🗝️"
    String name 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "licence_types" {
    String id "🗝️"
    String label 
    String description "❓"
    Int maximumUnitAllowed "❓"
    Int allowedUsersCount "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "systems" {
    String id "🗝️"
    String code 
    String name 
    String version "❓"
    String technicalDetails "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "modules" {
    String id "🗝️"
    String nameEs 
    String nameEn "❓"
    String namePt "❓"
    String icon "❓"
    Int order 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "menu_modules" {
    Int id "🗝️"
    MenuType menuType "❓"
    Float order 
    String labelEs 
    String labelEn "❓"
    String labelPt "❓"
    String details "❓"
    String icon "❓"
    String route "❓"
    Boolean full 
    Boolean light 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "type_devices" {
    String id "🗝️"
    String model 
    String description "❓"
    String family "❓"
    String subFamily "❓"
    DeviceAvailability available 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "accounts" {
    String id "🗝️"
    AccountCategory category 
    String denomination 
    String countryCode 
    CurrencyCode currency 
    AccountStatus status 
    String licenceNumber "❓"
    Boolean isLicenceMultipleCountry 
    Int maxHectares 
    Int maxFields 
    Int countFields 
    Int countLicences 
    Int countHectares 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "idempotency_keys" {
    String id "🗝️"
    String key 
    String endpoint 
    String requestHash 
    Json response "❓"
    DateTime createdAt 
    }
  

  "licences" {
    String id "🗝️"
    String countryCode "❓"
    Int activeUsersAllowed 
    Int amountLicencesAllowed "❓"
    LicenceStatus status 
    DateTime startDate 
    DateTime endDate 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "licence_seats" {
    String id "🗝️"
    Int seatNumber 
    LicenceSeatStatus status 
    String fantasyName "❓"
    String socialReason "❓"
    String tributaryCode "❓"
    String phone "❓"
    String address "❓"
    String locality "❓"
    String province "❓"
    String zipCode "❓"
    String secondaryContact "❓"
    String website "❓"
    String observation "❓"
    DateTime assignedAt "❓"
    DateTime releasedAt "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "users" {
    String id "🗝️"
    String cognitoId 
    String email 
    String username 
    UserState state 
    UserRole role "❓"
    String language 
    Boolean isAdmin "❓"
    Boolean isInternal "❓"
    CurrencyCode currency "❓"
    String photoName "❓"
    String activeSessionId "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "user_menu_permissions" {
    DateTime createdAt 
    }
  

  "companies" {
    String id "🗝️"
    String fantasyName 
    String socialReason 
    String tributaryCode 
    String fiscalSituation "❓"
    String email "❓"
    String phone "❓"
    String address "❓"
    String locality "❓"
    String province "❓"
    String zipCode "❓"
    String countryCode "❓"
    String website "❓"
    String secondaryContact "❓"
    String observation "❓"
    String companyLogo "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "corporate_contracts" {
    String id "🗝️"
    String code 
    String description 
    Boolean isActive 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "corporate_contract_companies" {
    String id "🗝️"
    Decimal participationPercentage 
    String activity "❓"
    }
  

  "cooperative_zones" {
    String id "🗝️"
    String code 
    String description 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "cooperative_categories" {
    String id "🗝️"
    String code 
    String description 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "licence_assignments" {
    String id "🗝️"
    Int seatNumber 
    String code 
    Int hectaresAllowed 
    String contact 
    String email 
    String fantasyName "❓"
    String socialReason "❓"
    String tributaryCode "❓"
    String phone "❓"
    String address "❓"
    String locality "❓"
    String province "❓"
    String zipCode "❓"
    String observation "❓"
    LicenceAssignmentStatus status 
    DateTime releasedAt "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "inputs" {
    String id "🗝️"
    String barCode "❓"
    String name 
    String description "❓"
    String brand "❓"
    String unitMeasurement "❓"
    Boolean stockByLot 
    String activePrincipal "❓"
    Float mermaVolatile "❓"
    Float minimumDose "❓"
    Float maximumDose "❓"
    Float recommendedDose "❓"
    Float replenishmentPoint "❓"
    Labor labors 
    Boolean isDefault 
    String chemicalComposition "❓"
    String toxicityClass "❓"
    String formulationDenomination "❓"
    String productUrl "❓"
    Float eiqValue "❓"
    String senasaId "❓"
    String documentFile "❓"
    String documentFileName "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "input_crop_applications" {
    String id "🗝️"
    Float minDose "❓"
    Float maxDose "❓"
    Float suggestedDose "❓"
    }
  

  "zones" {
    String id "🗝️"
    String name 
    String description "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "deposits" {
    String id "🗝️"
    String description 
    String owner "❓"
    Boolean isVirtual 
    Float lat "❓"
    Float lng "❓"
    Boolean isNegative 
    String address "❓"
    String zipCode "❓"
    String locality "❓"
    String province "❓"
    String countryCode "❓"
    Boolean hasSiloBag 
    Boolean hasHopper 
    Boolean hasSilo 
    Boolean hasDeposit 
    String taxId "❓"
    String siloBagId "❓"
    String status "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "deposit_locations" {
    String id "🗝️"
    String number "❓"
    String name 
    }
  

  "fields" {
    String id "🗝️"
    String name 
    Float hectares "❓"
    Float declaredHectares "❓"
    DateTime archivedAt "❓"
    String legacyId "❓"
    String legacyUuid "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "lot_layouts" {
    String id "🗝️"
    String name 
    DateTime promotedAt "❓"
    DateTime lockedAt "❓"
    String legacyBranchId "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "lots" {
    String id "🗝️"
    String name 
    Float hectares "❓"
    Float declaredHectares "❓"
    DateTime archivedAt "❓"
    String legacyId "❓"
    String legacyUuid "❓"
    String legacyName "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "campaigns" {
    String id "🗝️"
    String name 
    String description "❓"
    String zafras 
    DateTime startDate "❓"
    DateTime endDate "❓"
    CampaignState state 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "vehicles" {
    String id "🗝️"
    String vehicleType "❓"
    String make "❓"
    String model "❓"
    String modelYear "❓"
    String patent "❓"
    Float tara "❓"
    Float net "❓"
    Float gross "❓"
    String chassisNumber "❓"
    FuelType fuelType "❓"
    Float fuelCapacity "❓"
    String connectivity "❓"
    String owner "❓"
    DateTime lastMaintenance "❓"
    String insurer "❓"
    String coverageType "❓"
    String policyNumber "❓"
    DateTime insuranceStartDate "❓"
    DateTime insuranceDueDate "❓"
    String location "❓"
    Json insurancePolicyFile "❓"
    Json photoFile "❓"
    Json documentFile "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "vehicle_maintenances" {
    String id "🗝️"
    DateTime date "❓"
    Float km "❓"
    String description "❓"
    String observation "❓"
    DateTime nextMaintenanceDate "❓"
    Boolean done 
    DateTime createdAt 
    }
  

  "vehicle_specifications" {
    String id "🗝️"
    String name 
    String description "❓"
    }
  

  "social_entities" {
    String id "🗝️"
    String fullName "❓"
    String document "❓"
    String phone "❓"
    String taxSituation "❓"
    String email "❓"
    EntityType entityType "❓"
    String businessName "❓"
    String taxCode "❓"
    String mainContact "❓"
    String secondaryContact "❓"
    String nameMainContact "❓"
    String secondaryContactName "❓"
    String website "❓"
    String address "❓"
    String locality "❓"
    String zipCode "❓"
    String province "❓"
    String countryCode "❓"
    Boolean isActive 
    Boolean isEmployee 
    String fileNumber "❓"
    String licenseNumber "❓"
    String categories 
    Json logoFile "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "stocks" {
    String id "🗝️"
    StockItemType itemType 
    String zafra 
    String location 
    String nroLot 
    Decimal currentStock 
    Decimal reservedStock 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "stock_movements" {
    String id "🗝️"
    InOutDirection direction 
    Decimal amount 
    DateTime operationDate 
    DateTime dueDate "❓"
    String detail "❓"
    String voucher "❓"
    CurrencyCode currency "❓"
    Decimal totalValue "❓"
    String hours "❓"
    String unitMeasurement "❓"
    String documentFile "❓"
    String documentFileName "❓"
    String sourceType "❓"
    String sourceId "❓"
    String groupId "❓"
    DateTime createdAt 
    }
  

  "crop_balances" {
    String id "🗝️"
    String zafra 
    Decimal committedKg 
    Decimal deliveredKg 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "exit_fields" {
    String id "🗝️"
    DateTime creationDate 
    String zafra 
    String destination "❓"
    String ticket "❓"
    String transportDocumentRef "❓"
    String additionalInformation "❓"
    Decimal grossWeight 
    Decimal tareWeight 
    Decimal netWeight 
    Decimal humidityPercentage 
    Decimal mermaPercentage 
    Decimal volatilePercentage 
    Decimal otherPercentage 
    Decimal totalMerma 
    Decimal kgNet 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "withdrawal_orders" {
    String id "🗝️"
    Int orderNumber 
    WithdrawalOrderType orderType 
    WithdrawalState state 
    String fieldName "❓"
    String reason "❓"
    String unitMeasurement "❓"
    String zafra "❓"
    Json cropData "❓"
    String labor "❓"
    String laborNro "❓"
    DateTime creationDate "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "withdrawal_order_items" {
    String id "🗝️"
    String location 
    String nroLot 
    Decimal originalAmount 
    Decimal withdrawnAmount 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "withdrawal_order_withdrawals" {
    String id "🗝️"
    Decimal amount 
    DateTime withdrawalDate 
    DateTime createdAt 
    }
  

  "numerators" {
    String id "🗝️"
    NumeratorType numeratorType 
    Int lastNumerator 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "origin_destinations" {
    String id "🗝️"
    String name 
    Float lat "❓"
    Float lng "❓"
    Boolean isOrigin 
    Boolean isDestination 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "labor_services" {
    String id "🗝️"
    String service 
    String description "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "purchase_orders" {
    String id "🗝️"
    Int orderNumber 
    String businessName "❓"
    String businessLogo "❓"
    String address "❓"
    String locality "❓"
    String zipCode "❓"
    String countryCode "❓"
    String contact "❓"
    String commercialTerms "❓"
    Float subtotal "❓"
    Float taxPercentage "❓"
    Float taxValue "❓"
    Float otherPercentage "❓"
    Float otherValue "❓"
    Float totalValue "❓"
    Boolean sent 
    DateTime creationDate "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "purchase_order_items" {
    String id "🗝️"
    Float supplyAmount 
    String unitMeasurement "❓"
    Float unitPrice 
    DateTime createdAt 
    }
  

  "productive_units" {
    String id "🗝️"
    String name 
    String description "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "productive_unit_fields" {
    String id "🗝️"
    }
  

  "contract_sale_cereals" {
    String id "🗝️"
    Int contractNumber 
    DateTime contractDate 
    String zafra 
    Decimal brokerPercentage "❓"
    Decimal brokerAmountValue "❓"
    Decimal commissionAgentPercentage "❓"
    Decimal commissionAgentAmountValue "❓"
    String condition "❓"
    String paymentMethod "❓"
    Boolean isOpenContract 
    String contractType "❓"
    Decimal kg 
    Decimal kms "❓"
    Decimal quintalQuote "❓"
    Decimal valueQuote "❓"
    Decimal usdQuote "❓"
    Decimal valueUsdQuote "❓"
    CurrencyCode currency 
    Decimal amountValue "❓"
    Decimal valueCollected "❓"
    Boolean isActive 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "contract_delivery_dates" {
    String id "🗝️"
    DateTime deliveryDate 
    Decimal kg 
    Decimal deliveredKg "❓"
    Boolean isCompleted 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "transport_documents" {
    String id "🗝️"
    String documentNumber 
    DateTime issueDate 
    DateTime expirationDate "❓"
    String ctgNumber "❓"
    String tariff "❓"
    String entityCategoryCode "❓"
    String generatorTaxCode "❓"
    String generatorZipCode "❓"
    String exitFieldZipCode "❓"
    String onccaOperatorNumber "❓"
    String onccaPlantNumber "❓"
    String primarySenderTaxCode "❓"
    String secondarySenderTaxCode "❓"
    String secondarySender2TaxCode "❓"
    String matTaxCode "❓"
    String primarySaleBrokerTaxCode "❓"
    String secondarySaleBrokerTaxCode "❓"
    String deliveryRepresentativeTaxCode "❓"
    String receiverRepresentativeTaxCode "❓"
    Decimal estimatedKg 
    Decimal grossKg 
    Decimal tareKg 
    Decimal netKg 
    String buyerTaxCode "❓"
    String quotaAssignerTaxCode "❓"
    String quotaNumber "❓"
    DateTime quotaDate "❓"
    String recipientTaxCode "❓"
    Boolean isField 
    String recipientField "❓"
    String recipientLot "❓"
    String destinationTaxCode "❓"
    String destinationAddress "❓"
    String destinationLocality "❓"
    String destinationZipCode "❓"
    String destinationProvince "❓"
    String transporterTaxCode "❓"
    String transporterBusinessName "❓"
    String driverTaxCode "❓"
    String driverBusinessName "❓"
    Decimal kmToTravel "❓"
    String freightType "❓"
    Decimal referenceRate "❓"
    Decimal rateTT "❓"
    String packaging "❓"
    String quality "❓"
    DateTime departureDate "❓"
    String freightPayerTaxCode "❓"
    String freightIntermediaryTaxCode "❓"
    String observations "❓"
    TransportDocumentStatus status 
    String fileName "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "certificate_deposits" {
    String id "🗝️"
    String coe 
    DateTime issueDate "❓"
    String certificateType "❓"
    String grainAndType "❓"
    Int campaignYear "❓"
    String certificateFile "❓"
    String plantNumber "❓"
    String depositaryBusinessName "❓"
    String depositaryAddress "❓"
    String depositaryLocality "❓"
    String depositaryProvince "❓"
    String depositaryTaxCode "❓"
    String depositaryVatCondition "❓"
    String depositorBusinessName "❓"
    String depositorAddress "❓"
    String depositorLocality "❓"
    String depositorProvince "❓"
    String depositorTaxCode "❓"
    String depositorVatCondition "❓"
    String depositorGrossIncomeNumber "❓"
    Decimal storageRate "❓"
    Decimal haulageRate "❓"
    Decimal generalExpensesRate "❓"
    Decimal screeningRate "❓"
    Decimal dryingFromPercentage "❓"
    Decimal dryingToPercentage "❓"
    Decimal dryingRate "❓"
    Decimal excessRate "❓"
    Decimal otherRate "❓"
    String ratesObservations "❓"
    Decimal grossWeight "❓"
    Decimal mermaVolatile "❓"
    Decimal mermaDrying "❓"
    Decimal mermaScreening "❓"
    Decimal netWeight "❓"
    String paymentMethod "❓"
    Decimal generalExpensesAmount "❓"
    String vatRate "❓"
    Decimal vatAmount "❓"
    Decimal screeningAmount "❓"
    Decimal nonTaxedAmount "❓"
    Decimal dryingAmount "❓"
    Decimal vatPerceptions "❓"
    Decimal otherAmount "❓"
    Decimal otherPerceptions "❓"
    Decimal totalAmount "❓"
    String additionalData "❓"
    String analysisNumber "❓"
    String grade "❓"
    String proteinContent "❓"
    String factor "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "certificate_deposit_transports" {
    String id "🗝️"
    DateTime documentDate "❓"
    Decimal netKg 
    Decimal mermaScreeningKg "❓"
    Decimal screeningRate "❓"
    Decimal screeningAmount "❓"
    Decimal dryingHumidity "❓"
    Decimal mermaDryingKg "❓"
    Decimal dryingRate "❓"
    Decimal dryingAmount "❓"
    DateTime createdAt 
    }
  

  "campaign_expenses" {
    String id "🗝️"
    String zafra 
    String cropName "❓"
    Decimal hectares "❓"
    String alternativeCurrency "❓"
    Decimal alternativeCurrencyRate "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "campaign_expense_inputs" {
    String id "🗝️"
    Int position 
    String activityRef "❓"
    String sourceLineRef "❓"
    String laborRef "❓"
    String laborName "❓"
    String inputRef "❓"
    String inputName "❓"
    Decimal quantityPerHa "❓"
    Decimal hectares "❓"
    String unit "❓"
    String companyRef "❓"
    String companyName "❓"
    String contractRef "❓"
    String contractName "❓"
    Decimal unitValue "❓"
    Decimal totalValue 
    }
  

  "campaign_expense_harvests" {
    String id "🗝️"
    String activityRef "❓"
    String laborRef "❓"
    String cropRef "❓"
    String cropName "❓"
    String yieldUnit "❓"
    Decimal yieldQuantity "❓"
    String companyRef "❓"
    String companyName "❓"
    String contractRef "❓"
    String contractName "❓"
    Decimal unitValue "❓"
    Decimal totalValue 
    }
  

  "campaign_expense_services" {
    String id "🗝️"
    Int position 
    String activityRef "❓"
    String sourceLineRef "❓"
    DateTime date "❓"
    String laborRef "❓"
    String laborName "❓"
    String service "❓"
    String contractor "❓"
    Decimal units "❓"
    String unit "❓"
    Decimal hectares "❓"
    Decimal unitValue "❓"
    Decimal totalValue 
    }
  

  "campaign_expense_machineries" {
    String id "🗝️"
    Int position 
    String activityRef "❓"
    String sourceLineRef "❓"
    DateTime date "❓"
    String laborRef "❓"
    String laborName "❓"
    String vehicleRef "❓"
    String vehicleName "❓"
    Decimal hours "❓"
    Decimal totalValue 
    }
  

  "campaign_expense_machinery_concepts" {
    String id "🗝️"
    Int position 
    String conceptRef "❓"
    String conceptCode "❓"
    String conceptName "❓"
    String costCenter "❓"
    Decimal quantity "❓"
    String unit "❓"
    Decimal unitValue "❓"
    Decimal totalValue 
    }
  

  "campaign_expense_additionals" {
    String id "🗝️"
    Int position 
    DateTime date 
    String laborRef "❓"
    String laborName "❓"
    String companyRef "❓"
    String companyName "❓"
    String contractRef "❓"
    String contractName "❓"
    String expenseTypeRef "❓"
    String expenseTypeName "❓"
    String description "❓"
    Decimal amount 
    String reference "❓"
    }
  

  "crop_cycles" {
    String id "🗝️"
    String zafra 
    DateTime startDate "❓"
    DateTime endDate "❓"
    Decimal historicalYield "❓"
    String alternativeCurrency "❓"
    Decimal alternativeRate "❓"
    CurrencyOperation alternativeOperation "❓"
    Decimal futurePrice "❓"
    Boolean isValued 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "crop_cycle_supply_prices" {
    String id "🗝️"
    Decimal unitPrice 
    }
  

  "crop_cycle_service_prices" {
    String id "🗝️"
    Decimal unitPrice 
    }
  

  "activities" {
    String id "🗝️"
    ActivityType type 
    ActivityStatus status 
    Boolean inPlan 
    DateTime date 
    Decimal hectares "❓"
    String comment "❓"
    Decimal estimatedYield "❓"
    Decimal estimatedYieldTotal "❓"
    Decimal estimatedHarvestPrice "❓"
    Boolean fertilization "❓"
    Boolean phytosanitary "❓"
    Decimal temperatureMin "❓"
    Decimal temperatureMax "❓"
    Decimal humidityMin "❓"
    Decimal humidityMax "❓"
    Decimal windMin "❓"
    Decimal windMax "❓"
    Decimal totalCost 
    Int workOrderNumber "❓"
    DateTime workOrderIssuedAt "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "activity_sowing_details" {
    Decimal seedWeight1000 "❓"
    Decimal targetDensity "❓"
    Decimal totalSeeds "❓"
    Decimal rowSpacing "❓"
    String sowingType "❓"
    Decimal depth "❓"
    String inoculantBrand "❓"
    String inoculantFormulation "❓"
    }
  

  "activity_supplies" {
    String id "🗝️"
    Int position 
    Decimal dosePerHa 
    Decimal totalQuantity 
    Decimal hectares "❓"
    Decimal unitPrice "❓"
    Decimal totalCost 
    String location "❓"
    String lotNumber "❓"
    }
  

  "activity_services" {
    String id "🗝️"
    Int position 
    String description "❓"
    Decimal units 
    Decimal unitPrice 
    Decimal totalCost 
    String comment "❓"
    }
  

  "activity_vehicles" {
    String id "🗝️"
    Int position 
    Decimal hours "❓"
    }
  

  "activity_executions" {
    String id "🗝️"
    DateTime date 
    DateTime startTime "❓"
    DateTime endTime "❓"
    Decimal hectares "❓"
    String comment "❓"
    Decimal temperatureMin "❓"
    Decimal temperatureMax "❓"
    Decimal humidityMin "❓"
    Decimal humidityMax "❓"
    Decimal windMin "❓"
    Decimal windMax "❓"
    Decimal harvestYield "❓"
    Decimal harvestMoisture "❓"
    Decimal harvestKg "❓"
    Decimal totalCost 
    Boolean quick 
    DateTime createdAt 
    }
  

  "execution_supplies" {
    String id "🗝️"
    Int position 
    Decimal dosePerHa 
    Decimal totalQuantity 
    Decimal unitPrice "❓"
    Decimal totalCost 
    String location "❓"
    String lotNumber "❓"
    Decimal stockAmount 
    }
  

  "execution_services" {
    String id "🗝️"
    Int position 
    String description "❓"
    Decimal units 
    Decimal unitPrice 
    Decimal totalCost 
    String comment "❓"
    }
  

  "execution_vehicles" {
    String id "🗝️"
    Int position 
    Decimal hours "❓"
    }
  

  "field_notes" {
    String id "🗝️"
    DateTime date 
    String name 
    DateTime nextVisit "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "field_note_points" {
    String id "🗝️"
    Int position 
    String name "❓"
    String notes "❓"
    }
  

  "field_note_point_details" {
    String id "🗝️"
    Int position 
    String name 
    String value "❓"
    }
  

  "field_note_point_files" {
    String id "🗝️"
    Int position 
    FieldNoteFileKind kind 
    String fileName 
    String originalName "❓"
    }
  

  "soil_analyses" {
    String id "🗝️"
    DateTime date 
    String labReference "❓"
    String technicalManager "❓"
    String registrationNumber "❓"
    String characterization1 "❓"
    String characterization2 "❓"
    Decimal depth "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "soil_analysis_values" {
    String id "🗝️"
    String variable 
    Decimal value 
    }
  

  "soil_analysis_files" {
    String id "🗝️"
    Int position 
    String fileName 
    String originalName "❓"
    }
  
    "crops" |o--|| "CropType" : "enum:cropType"
    "crops" |o--}o "Labor" : "enum:labors"
    "movement_types" |o--|| "StockSumType" : "enum:stockSum"
    "cost_expenses" }o--|| "accounts" : "account"
    "device_types" |o--|| "DeviceStatus" : "enum:status"
    "vehicle_types" }o--|| "accounts" : "account"
    "licence_types" }o--|o "systems" : "system"
    "menu_modules" |o--|o "MenuType" : "enum:menuType"
    "menu_modules" }o--|| "modules" : "module"
    "menu_modules" }o--|o "systems" : "system"
    "menu_modules" |o--|o "menu_modules" : "parent"
    "type_devices" |o--|| "DeviceAvailability" : "enum:available"
    "accounts" |o--|| "AccountCategory" : "enum:category"
    "accounts" |o--|| "CurrencyCode" : "enum:currency"
    "accounts" |o--|| "AccountStatus" : "enum:status"
    "idempotency_keys" }o--|| "accounts" : "account"
    "licences" }o--|| "accounts" : "account"
    "licences" }o--|| "licence_types" : "licenceType"
    "licences" |o--|| "LicenceStatus" : "enum:status"
    "licence_seats" }o--|| "accounts" : "account"
    "licence_seats" }o--|| "licences" : "licence"
    "licence_seats" |o--|| "LicenceSeatStatus" : "enum:status"
    "licence_seats" |o--|o "users" : "adminUser"
    "licence_seats" }o--|o "zones" : "zone"
    "licence_seats" }o--|o "cooperative_categories" : "cooperativeCategory"
    "users" }o--|| "licences" : "licence"
    "users" |o--|| "UserState" : "enum:state"
    "users" |o--|o "UserRole" : "enum:role"
    "users" |o--|o "CurrencyCode" : "enum:currency"
    "user_menu_permissions" }o--|| "users" : "user"
    "user_menu_permissions" }o--|| "menu_modules" : "menuModule"
    "companies" }o--|| "accounts" : "account"
    "corporate_contracts" }o--|| "accounts" : "account"
    "corporate_contracts" }o--|o "campaigns" : "campaign"
    "corporate_contract_companies" }o--|| "corporate_contracts" : "contract"
    "corporate_contract_companies" }o--|| "companies" : "company"
    "cooperative_zones" }o--|| "accounts" : "account"
    "cooperative_categories" }o--|| "accounts" : "account"
    "licence_assignments" }o--|| "accounts" : "licensorAccount"
    "licence_assignments" |o--|| "accounts" : "licenseeAccount"
    "licence_assignments" }o--|| "cooperative_zones" : "zone"
    "licence_assignments" }o--|| "cooperative_categories" : "category"
    "licence_assignments" |o--|| "LicenceAssignmentStatus" : "enum:status"
    "inputs" }o--|o "accounts" : "account"
    "inputs" }o--|o "countries" : "country"
    "inputs" |o--|o "inputs" : "replacement"
    "inputs" |o--}o "Labor" : "enum:labors"
    "inputs" }o--|o "input_types" : "inputType"
    "inputs" }o--|o "categories" : "category"
    "inputs" }o--|o "crops" : "crop"
    "input_crop_applications" }o--|| "inputs" : "input"
    "input_crop_applications" }o--|| "crops" : "crop"
    "zones" }o--|| "accounts" : "account"
    "zones" }o--|o "countries" : "country"
    "deposits" }o--|| "accounts" : "account"
    "deposit_locations" }o--|| "deposits" : "deposit"
    "fields" }o--|| "accounts" : "account"
    "fields" }o--|o "countries" : "country"
    "lot_layouts" }o--|| "accounts" : "account"
    "lot_layouts" |o--|o "lot_layouts" : "sourceLayout"
    "lots" }o--|| "fields" : "field"
    "lots" }o--|| "lot_layouts" : "layout"
    "lots" |o--|o "lots" : "sourceLot"
    "campaigns" }o--|| "accounts" : "account"
    "campaigns" }o--|o "zones" : "zone"
    "campaigns" |o--|| "CampaignState" : "enum:state"
    "campaigns" }o--|| "lot_layouts" : "lotLayout"
    "vehicles" }o--|| "accounts" : "account"
    "vehicles" |o--|o "FuelType" : "enum:fuelType"
    "vehicle_maintenances" }o--|| "vehicles" : "vehicle"
    "vehicle_specifications" }o--|| "vehicles" : "vehicle"
    "social_entities" }o--|| "accounts" : "account"
    "social_entities" |o--|o "EntityType" : "enum:entityType"
    "stocks" }o--|| "accounts" : "account"
    "stocks" |o--|| "StockItemType" : "enum:itemType"
    "stocks" }o--|o "inputs" : "input"
    "stocks" }o--|o "crops" : "crop"
    "stocks" }o--|o "campaigns" : "campaign"
    "stocks" }o--|| "deposits" : "deposit"
    "stock_movements" }o--|| "accounts" : "account"
    "stock_movements" }o--|| "stocks" : "stock"
    "stock_movements" }o--|| "movement_types" : "movementType"
    "stock_movements" |o--|| "InOutDirection" : "enum:direction"
    "stock_movements" |o--|o "CurrencyCode" : "enum:currency"
    "stock_movements" }o--|o "fields" : "field"
    "stock_movements" }o--|o "lots" : "lot"
    "stock_movements" }o--|o "users" : "user"
    "crop_balances" }o--|| "accounts" : "account"
    "crop_balances" }o--|| "campaigns" : "campaign"
    "crop_balances" }o--|| "crops" : "crop"
    "exit_fields" }o--|| "accounts" : "account"
    "exit_fields" }o--|| "campaigns" : "campaign"
    "exit_fields" }o--|o "fields" : "field"
    "exit_fields" }o--|o "lots" : "lot"
    "exit_fields" }o--|| "crops" : "crop"
    "exit_fields" }o--|| "deposits" : "deposit"
    "exit_fields" }o--|o "vehicles" : "vehicle"
    "exit_fields" }o--|o "vehicles" : "truckTrailer"
    "exit_fields" }o--|o "social_entities" : "transporter"
    "exit_fields" }o--|o "social_entities" : "trucker"
    "exit_fields" }o--|o "social_entities" : "harvester"
    "exit_fields" }o--|o "users" : "user"
    "withdrawal_orders" }o--|| "accounts" : "account"
    "withdrawal_orders" |o--|| "WithdrawalOrderType" : "enum:orderType"
    "withdrawal_orders" |o--|| "WithdrawalState" : "enum:state"
    "withdrawal_orders" }o--|o "campaigns" : "campaign"
    "withdrawal_orders" }o--|o "social_entities" : "withdraw"
    "withdrawal_orders" }o--|o "social_entities" : "contractor"
    "withdrawal_order_items" }o--|| "withdrawal_orders" : "withdrawalOrder"
    "withdrawal_order_items" }o--|| "inputs" : "input"
    "withdrawal_order_items" }o--|| "deposits" : "deposit"
    "withdrawal_order_withdrawals" }o--|| "withdrawal_order_items" : "item"
    "withdrawal_order_withdrawals" }o--|o "users" : "user"
    "numerators" }o--|| "accounts" : "account"
    "numerators" |o--|| "NumeratorType" : "enum:numeratorType"
    "origin_destinations" }o--|| "accounts" : "account"
    "labor_services" }o--|| "accounts" : "account"
    "purchase_orders" }o--|| "accounts" : "account"
    "purchase_orders" }o--|o "social_entities" : "business"
    "purchase_order_items" }o--|| "purchase_orders" : "purchaseOrder"
    "purchase_order_items" }o--|| "inputs" : "input"
    "productive_units" }o--|| "accounts" : "account"
    "productive_unit_fields" }o--|| "productive_units" : "productiveUnit"
    "productive_unit_fields" }o--|| "fields" : "field"
    "contract_sale_cereals" }o--|| "accounts" : "account"
    "contract_sale_cereals" }o--|| "campaigns" : "campaign"
    "contract_sale_cereals" }o--|| "companies" : "company"
    "contract_sale_cereals" }o--|| "crops" : "crop"
    "contract_sale_cereals" }o--|o "social_entities" : "producer"
    "contract_sale_cereals" }o--|o "social_entities" : "buyer"
    "contract_sale_cereals" }o--|o "origin_destinations" : "destination"
    "contract_sale_cereals" }o--|o "social_entities" : "deliverer"
    "contract_sale_cereals" }o--|o "social_entities" : "broker"
    "contract_sale_cereals" }o--|o "social_entities" : "commissionAgent"
    "contract_sale_cereals" |o--|| "CurrencyCode" : "enum:currency"
    "contract_delivery_dates" }o--|| "contract_sale_cereals" : "contract"
    "transport_documents" }o--|| "accounts" : "account"
    "transport_documents" }o--|| "companies" : "company"
    "transport_documents" }o--|| "exit_fields" : "exitField"
    "transport_documents" }o--|| "contract_sale_cereals" : "contract"
    "transport_documents" }o--|o "vehicles" : "vehicleChassis"
    "transport_documents" }o--|o "vehicles" : "vehicleTrailer1"
    "transport_documents" }o--|o "vehicles" : "vehicleTrailer2"
    "transport_documents" |o--|| "TransportDocumentStatus" : "enum:status"
    "certificate_deposits" }o--|| "accounts" : "account"
    "certificate_deposits" }o--|o "campaigns" : "campaign"
    "certificate_deposit_transports" }o--|| "certificate_deposits" : "certificate"
    "certificate_deposit_transports" |o--|| "transport_documents" : "transportDocument"
    "campaign_expenses" }o--|| "accounts" : "account"
    "campaign_expenses" }o--|| "campaigns" : "campaign"
    "campaign_expenses" }o--|| "fields" : "field"
    "campaign_expenses" }o--|| "lots" : "lot"
    "campaign_expenses" }o--|o "crops" : "crop"
    "campaign_expense_inputs" }o--|| "campaign_expenses" : "expense"
    "campaign_expense_harvests" |o--|| "campaign_expenses" : "expense"
    "campaign_expense_services" }o--|| "campaign_expenses" : "expense"
    "campaign_expense_machineries" }o--|| "campaign_expenses" : "expense"
    "campaign_expense_machinery_concepts" }o--|| "campaign_expense_machineries" : "machinery"
    "campaign_expense_additionals" }o--|| "campaign_expenses" : "expense"
    "crop_cycles" }o--|| "accounts" : "account"
    "crop_cycles" }o--|| "campaigns" : "campaign"
    "crop_cycles" }o--|| "lots" : "lot"
    "crop_cycles" }o--|o "crops" : "crop"
    "crop_cycles" |o--|o "CurrencyOperation" : "enum:alternativeOperation"
    "crop_cycle_supply_prices" }o--|| "crop_cycles" : "cycle"
    "crop_cycle_supply_prices" }o--|| "inputs" : "input"
    "crop_cycle_service_prices" }o--|| "crop_cycles" : "cycle"
    "crop_cycle_service_prices" }o--|| "labor_services" : "laborService"
    "activities" }o--|| "accounts" : "account"
    "activities" }o--|| "crop_cycles" : "cycle"
    "activities" |o--|| "ActivityType" : "enum:type"
    "activities" |o--|| "ActivityStatus" : "enum:status"
    "activities" }o--|o "social_entities" : "contractor"
    "activities" }o--|o "social_entities" : "engineer"
    "activities" |o--|o "withdrawal_orders" : "withdrawalOrder"
    "activity_sowing_details" |o--|| "activities" : "activity"
    "activity_supplies" }o--|| "activities" : "activity"
    "activity_supplies" }o--|| "inputs" : "input"
    "activity_supplies" }o--|o "deposits" : "deposit"
    "activity_services" }o--|| "activities" : "activity"
    "activity_services" }o--|o "labor_services" : "laborService"
    "activity_services" }o--|o "social_entities" : "contractor"
    "activity_vehicles" }o--|| "activities" : "activity"
    "activity_vehicles" }o--|| "vehicles" : "vehicle"
    "activity_executions" }o--|| "accounts" : "account"
    "activity_executions" |o--|| "activities" : "activity"
    "activity_executions" }o--|o "social_entities" : "contractor"
    "activity_executions" }o--|o "social_entities" : "engineer"
    "activity_executions" }o--|o "deposits" : "harvestDeposit"
    "activity_executions" }o--|o "users" : "user"
    "execution_supplies" }o--|| "activity_executions" : "execution"
    "execution_supplies" }o--|| "inputs" : "input"
    "execution_supplies" }o--|| "deposits" : "deposit"
    "execution_services" }o--|| "activity_executions" : "execution"
    "execution_services" }o--|o "labor_services" : "laborService"
    "execution_services" }o--|o "social_entities" : "contractor"
    "execution_vehicles" }o--|| "activity_executions" : "execution"
    "execution_vehicles" }o--|| "vehicles" : "vehicle"
    "field_notes" }o--|| "accounts" : "account"
    "field_notes" }o--|| "lots" : "lot"
    "field_notes" }o--|o "campaigns" : "campaign"
    "field_notes" }o--|o "users" : "user"
    "field_note_points" }o--|| "field_notes" : "note"
    "field_note_point_details" }o--|| "field_note_points" : "point"
    "field_note_point_files" }o--|| "field_note_points" : "point"
    "field_note_point_files" |o--|| "FieldNoteFileKind" : "enum:kind"
    "soil_analyses" }o--|| "accounts" : "account"
    "soil_analyses" }o--|| "lots" : "lot"
    "soil_analyses" }o--|o "campaigns" : "campaign"
    "soil_analyses" }o--|o "social_entities" : "laboratory"
    "soil_analyses" }o--|o "users" : "user"
    "soil_analysis_values" }o--|| "soil_analyses" : "analysis"
    "soil_analysis_files" }o--|| "soil_analyses" : "analysis"
```
