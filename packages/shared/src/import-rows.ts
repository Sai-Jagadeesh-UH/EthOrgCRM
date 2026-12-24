// UI1 SQLite storage rows. Keep encrypted fields server-side.
export interface ImportRows {
  homes: {
    home_id: string;
    home_name: string;
  };
  clients: {
    client_id: string;
    pid_encrypted: Uint8Array;
  };
  referral_sources: {
    referral_source_id: string;
    referral_source_name: string;
  };
  programs: {
    program_id: string;
    program_name: string;
  };
  levels_of_care: {
    loc_id: string;
    loc_name: string;
  };
  case_managers: {
    case_manager_id: string;
    case_manager_name: string;
  };
  offices: {
    office_id: string;
    office_name: string;
  };
  home_versions: {
    home_version_id: number;
    home_id: string;
    address: string;
    home_operation: string | null;
    updated_on: string;
    retired_on: string | null;
  };
  client_versions: {
    client_version_id: number;
    client_id: string;
    client_name: string;
    client_mask: string;
    region: string;
    county: string;
    referral_source_id: string;
    updated_on: string;
    retired_on: string | null;
  };
  records: {
    record_id: number;
    home_version_id: number;
    client_version_id: number;
    program_id: string;
    loc_id: string;
    case_manager_id: string;
    office_id: string;
    reported_age: number;
    is_respite: number;
    start_date: string;
    end_date: string;
    home_rate_cents: number;
    agency_rate_cents: number;
    created_on: string;
  };
}
