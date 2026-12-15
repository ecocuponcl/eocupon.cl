export const ECO_TWA_START_PATH = "/dashboard/mis-cupones"
export const ECO_TWA_NEXT_PARAM = "next"

export function ecoTwaReturnTo(params: URLSearchParams) {
  return params.get(ECO_TWA_NEXT_PARAM) === ECO_TWA_START_PATH ? ECO_TWA_START_PATH : null
}

export function ecoTwaLoginPath() {
  return "/auth/login?" + new URLSearchParams({ [ECO_TWA_NEXT_PARAM]: ECO_TWA_START_PATH }).toString()
}
