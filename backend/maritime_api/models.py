from django.db import models


class PortTerminal(models.Model):
    """
    Modèle stockant les terminaux portuaires et rades du Gabon (Owendo & Port-Gentil)
    ainsi que leur Indice de Fluidité & Performance Portuaire (IFPP).
    """
    terminal_id = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=180)
    city = models.CharField(max_length=120)
    hub = models.CharField(max_length=64, db_index=True)
    operator = models.CharField(max_length=140)
    primary_cargo = models.CharField(max_length=200)
    max_draft_m = models.FloatField()
    num_berths = models.IntegerField()
    berth_occupancy_ratio = models.FloatField()
    mean_wait_hours = models.FloatField()
    handling_rate_tph = models.FloatField()
    annual_throughput_mt = models.FloatField()
    ifpp_score = models.FloatField()
    ifpp_regime = models.CharField(max_length=90)
    erlang_c_wait_prob = models.FloatField(default=0.0)
    center_lat = models.FloatField()
    center_lon = models.FloatField()
    geojson_polygon = models.JSONField(default=dict)

    class Meta:
        ordering = ["-annual_throughput_mt"]

    def __str__(self):
        return f"{self.terminal_id} - {self.name} (IFPP: {self.ifpp_score})"


class AISVesselCall(models.Model):
    """
    Modèle stockant les navires AIS suivis dans l'Estuaire du Komo (Owendo)
    et au Cap Lopez (Port-Gentil), avec estimation hydrostatique ΔDraft × TPC.
    """
    mmsi = models.CharField(max_length=20, unique=True)
    imo = models.CharField(max_length=20)
    vessel_name = models.CharField(max_length=120)
    flag = models.CharField(max_length=64)
    vessel_type = models.CharField(max_length=80, db_index=True)
    status_ais = models.CharField(max_length=64, db_index=True)
    hub = models.CharField(max_length=64, db_index=True)
    terminal_id = models.CharField(max_length=32)
    cargo_subtype = models.CharField(max_length=160)
    destination = models.CharField(max_length=120)
    destination_region = models.CharField(max_length=64, db_index=True)
    length_m = models.FloatField()
    beam_m = models.FloatField()
    dwt_tonnes = models.FloatField()
    draft_arrival_m = models.FloatField()
    draft_departure_m = models.FloatField()
    delta_draft_m = models.FloatField()
    tpc_tonnes_per_cm = models.FloatField()
    estimated_cargo_tonnes = models.FloatField()
    cargo_value_musd = models.FloatField()
    cargo_value_bn_xaf = models.FloatField()
    wait_hours = models.FloatField()
    berth_hours = models.FloatField()
    speed_knots = models.FloatField()
    heading_deg = models.FloatField()
    lat = models.FloatField()
    lon = models.FloatField()

    class Meta:
        ordering = ["-estimated_cargo_tonnes"]

    def __str__(self):
        return f"{self.vessel_name} ({self.mmsi}) - {self.hub}"


class CommodityTimeseries(models.Model):
    """
    Série temporelle mensuelle (2020-2025) des cours mondiaux des matières premières
    gabonaises (Manganèse 44% Mn, Pétrole Brent/Rabi, Bois Okoumé), BDI et recettes XAF.
    """
    period_label = models.CharField(max_length=16, unique=True, db_index=True)
    date = models.CharField(max_length=16)
    year = models.IntegerField(db_index=True)
    month = models.IntegerField()
    brent_crude_usd_bbl = models.FloatField()
    rabi_light_usd_bbl = models.FloatField()
    manganese_44_usd_dmtu = models.FloatField()
    manganese_44_usd_t = models.FloatField()
    okoume_sawn_eur_m3 = models.FloatField()
    okoume_sawn_usd_m3 = models.FloatField()
    baltic_dry_index = models.FloatField()
    usd_xaf_rate = models.FloatField()
    manganese_export_kt = models.FloatField()
    oil_export_mbbl = models.FloatField()
    wood_export_km3 = models.FloatField()
    owendo_vessel_calls = models.IntegerField()
    port_gentil_vessel_calls = models.IntegerField()
    total_vessel_calls = models.IntegerField()
    mean_wait_owendo_hours = models.FloatField()
    mean_wait_port_gentil_hours = models.FloatField()
    manganese_revenue_bn_xaf = models.FloatField()
    oil_revenue_bn_xaf = models.FloatField()
    wood_revenue_bn_xaf = models.FloatField()
    total_export_revenue_bn_xaf = models.FloatField()

    class Meta:
        ordering = ["period_label"]

    def __str__(self):
        return f"{self.period_label} - {self.total_export_revenue_bn_xaf} Mds XAF"


class MacroOfficialBenchmark(models.Model):
    """
    Historique de référence macro-économique officielle du Gabon (2020-2025)
    Sources : DGEPF (Ministère de l'Économie), BEAC, Loi de Finances & FMI.
    Permet de calibrer et distinguer :
    1) Le PIB Nominal du Gabon (~12 480 Mds FCFA)
    2) La Valeur Marchande Brute FOB des Exportations (CA des opérateurs miniers/pétroliers/bois ~ 5 500 Mds FCFA, soit ~44% du PIB)
    3) Les Recettes Budgétaires Totales de l'État (Loi de Finances ~ 2 720 Mds FCFA, soit ~21,8% du PIB)
    4) Les Recettes Fiscales & Douanières Nettes revenant à l'État sur ces exportations (~1 320 Mds FCFA, soit ~10,6% du PIB)
    """
    year = models.IntegerField(unique=True, db_index=True)
    gdp_nominal_bn_xaf = models.FloatField(help_text="PIB nominal du Gabon en Milliards FCFA")
    fob_exports_total_bn_xaf = models.FloatField(
        help_text="Valeur marchande brute FOB des exportations (CA Entreprises) en Milliards FCFA"
    )
    exports_to_gdp_pct = models.FloatField(help_text="Ratio Exportations FOB / PIB (%)")
    state_total_budget_revenue_bn_xaf = models.FloatField(
        help_text="Recettes budgétaires totales de l'État (Loi de Finances) en Milliards FCFA"
    )
    state_fiscal_export_take_bn_xaf = models.FloatField(
        help_text="Recettes fiscales/douanières/redevances nettes pour l'État issues des exportations maritimes (Mds FCFA)"
    )
    fiscal_take_to_gdp_pct = models.FloatField(
        help_text="Part des recettes fiscales d'exportation dans le PIB (%)"
    )
    effective_tax_royalty_rate_pct = models.FloatField(
        help_text="Taux de prélèvement public effectif sur la valeur FOB exportée (%)"
    )
    source_reference = models.CharField(max_length=160, default="DGEPF Gabon / BEAC / Loi de Finances")

    class Meta:
        ordering = ["year"]

    def __str__(self):
        return (
            f"Gabon {self.year} | PIB: {self.gdp_nominal_bn_xaf} Mds XAF | "
            f"Export FOB: {self.fob_exports_total_bn_xaf} Mds | État: {self.state_fiscal_export_take_bn_xaf} Mds"
        )

