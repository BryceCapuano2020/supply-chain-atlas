#!/usr/bin/env python3
"""Generate the short-excerpt, provenance-first X-LAB RS7 seed bundle."""
import hashlib, json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
CAPTURED_AT="2026-10-10T03:17:03Z"  # clock read immediately after fresh retrievals
URLS={
"sb":"https://www.sportsbasement.com/products/rs7","xlab":"https://xds.co/products/rs7",
"branta":"https://xds.co/en-intl/pages/branta","tech":"https://xds.co/pages/technology",
"connect":"https://xds.co/en-intl/pages/support/connectivity","catalog":"https://sports-w.com/catalog/xlab_2026.pdf?vs=20260522",
"gov":"https://www.szgm.gov.cn/gkmlpt/content/8/8515/post_8515817.html?jump=false",
"customs":"https://files.customs.gov.vn/CustomsCMS/TONG_CUC/2022/2/11/DSsoitruocTongHop(11.2).pdf",
"sumc":"https://sumc-chain.com/en/","fcc":"https://fccid.io/2BTR6-T901/Internal-Photos/Internal-photos-9074328",
"rouleur":"https://rouleurcycles.co.nz/products/x-lab-branta-powermeter-spider-t901-b-for-2x",
"store":"https://www.sportsbasement.com/blogs/stores/san-francisco-presidio","press":"https://www.prnewswire.com/news-releases/x-lab-doubles-down-on-retail-first-strategy-with-sports-basement-launching-statewide-across-california-302797255.html","owner":None}
SOURCES=[
("sb","RS7","Sports Basement","retailer"),("xlab","RS7","X-LAB","manufacturer"),
("branta","Branta components","X-LAB","manufacturer"),("tech","Technology","X-LAB","manufacturer"),
("connect","Connectivity support","X-LAB","manufacturer"),("catalog","X-LAB 2026 catalog","Sports-W distributor catalog","manufacturer_catalog"),
("gov","Company profile: Shenzhen Xidesheng Bicycle Co., Ltd.","Guangming District People's Government","government"),
("customs","Import cargo inspection list, 19 January 2022","Vietnam Customs","government"),
("sumc","SUMC chain products and company information","SUMC","manufacturer"),
("fcc","FCC ID 2BTR6-T901 internal photos filing","FCC ID mirror","regulatory_mirror"),
("rouleur","X-LAB Branta Powermeter Spider T901-B for 2x","Rouleur Cycles","retailer"),
("store","San Francisco Presidio store","Sports Basement","retailer"),("press","X-LAB/Sports Basement launch announcement","X-LAB via PR Newswire","manufacturer"),
("owner","Owner statement in conversation","Bike owner","owner_statement")]
sources=[{"id":i,"title":t,"publisher":p,"url":URLS[i],"kind":k,"retrieved_at":CAPTURED_AT} for i,t,p,k in SOURCES]
# snapshots: id, source id, exact short excerpt, source locator. No full-page captures.
SN=[
("sb-frame","sb","T-700","Sports Basement RS7 components table, Frame row (line 1644)"),("sb-fork","sb","T-700","Fork row (1645)"),
("sb-cockpit","sb","Branta Carbon Integrated","Handlebar / Stem row (1646)"),("sb-post","sb","Aero Profile","Seatpost row (1647)"),
("sb-rd","sb","RD-R7100","Rear Derailleur row (1648)"),("sb-fd","sb","FD-R7100","Front Derailleur row (1649)"),
("sb-shifters","sb","ST-R7120","Shifters row (1650)"),("sb-brakes","sb","BR-R7170","Brakes row (1651)"),
("sb-cassette","sb","CS-R9012","Cassette row (1652)"),("sb-crank","sb","Branta Alloy Power Meter","Crankset row (1653)"),
("sb-bb","sb","BSA 24mm","Bottom Bracket row (1654)"),("sb-rotors","sb","SM-RT70","Rotors row (1655)"),
("sb-chain","sb","SX12","Chain row (1656)"),("sb-wheel","sb","C45 Base","Wheelset row (1657)"),
("sb-tires","sb","R332","Tires row (1658)"),("sb-saddle","sb","R302","Saddle row (1659)"),
("owner-text","owner","mechanical. just bought it from sports basement presidio","Verbatim user statement in this conversation"),
("xlab-frame","xlab","Toray T800","Current US RS7 specifications, Frame (lines 365–368)"),
("xlab-cassette","xlab","CS-R7101","Cassette (lines 397–399)"),("xlab-chain","xlab","CN-M7100","Chain (lines 414–416)"),
("xlab-tires","xlab","R301 30C","Tires (lines 422–424)"),("catalog-wheel","catalog","C50 Base","RS7 Wheelset, printed page 7 (lines 265–266)"),
("branta-inhouse","branta","Branta™ is XDS’ in-house componentry","Branta Advantage (lines 130–133)"),
("branta-system","branta","wheelsets, cranksets, integrated power meter systems","In-house Componentry (lines 134–137)"),
("tech-process","tech","mold, cure, align, and test in-house","Raw Materials to Finished Bikes (lines 139–140)"),
("conn-dual","connect","dual-sided","Connectivity FAQ (lines 204–208)"),
("conn-ant","connect","through ANT+","Connectivity FAQ (lines 209–215)"),
("conn-ble","connect","Bluetooth to the X‑LAB Bikes app","Connectivity FAQ (lines 213–215)"),
("gov-established","gov","成立于1995年","Company profile paragraph 1, line 48; Chinese excerpt says established in 1995"),
("gov-carbon","gov","深圳市喜德盛碳纤科技有限公司","Company profile paragraph 2, line 50; subsidiary name"),
("sumc-model","sumc","SX12","Product series → 12 Speed; indexed search-result extract (crawl about five months old; direct open timed out during capture)"),
("sumc-maker","sumc","specializing in the production of high -end bicycle chains","Company description; indexed search-result extract (crawl about five months old; direct open timed out during capture)"),
("sumc-city","sumc","Tangxia Town, Dongguan City","Contact / address; indexed search-result extract (crawl about five months old; direct open timed out during capture)"),
("fcc-device","fcc","XDS Spider Power Meter T901","Filing title / equipment class (lines 6–17)"),
("fcc-applicant","fcc","Shenzhen Xidesheng Bicycle Co., Ltd.","Applicant (line 15)"),
("t901b","rouleur","T901-B BCD 110 for 2x Alloy Cranks (8 Bolt)","Product variant (line 393)"),
("store-loc","store","610 Old Mason Street\nSan Francisco, CA 94129","Store heading/address (lines 1411, 1419–1420)"),
("xlab-xds","press","performance brand of the world's largest bike maker XDS","X-LAB-issued announcement, opening paragraph (line 474)"),
("customs-party","customs","XDS BICYCLE\n(CAMBODIA )\nCO.,LTD","Cargo entry consignee, printed PDF p.1201 (zero-indexed P1200), lines 84653–84655"),
("customs-city","customs","KRONG SVAY\nRIENG,","Consignee address, printed PDF p.1201 (zero-indexed P1200), lines 84663–84665"),
("customs-goods","customs","BICYCLE\nPARTS","Cargo entry goods description, printed PDF p.1201 (zero-indexed P1200), lines 84686–84688"),
("customs-destination","customs","FINAL DESTINATION=\nSVAYRIENG,\nCAMBODIA","Cargo entry destination, printed PDF p.1201 (zero-indexed P1200), lines 84701–84703"),
("customs-transit","customs","CAMBODIA VIA HO CHI\nMINH CAT LAI PORT BY\nTRUCK TO CONSIGNEE","Cargo movement description, printed PDF p.1201 (zero-indexed P1200), lines 84691–84695")]
smap={x[0]:x for x in SN}
snapshots=[]
for sid,src,content,loc in SN:
 snapshots.append({"id":sid,"source_id":src,"original_url":URLS[src],"capture_method":"human_web_extraction" if src=="owner" else ("search_result_extraction" if src=="sumc" else "web_extraction"),"retrieved_at":CAPTURED_AT,"content":content,"sha256":hashlib.sha256(content.encode()).hexdigest()})
claims=[]; node_claims={}
def claim(cid,sub,pred,val,stmt,status,scope,cites,prem=None,conf=None):
 c={"id":cid,"subject_id":sub,"predicate":pred,"value":val,"statement":stmt,"status":status,"scope":scope,
 "citations":[{"source_id":src,"snapshot_id":snap,"locator":smap[snap][3],"quote":smap[snap][2]} for src,snap,loc in cites],
 "premise_claim_ids":prem or [],"conflicts_with":conf or []}
 claims.append(c); node_claims.setdefault(sub,[]).append(cid)
components=[
("frame","Frame","frameset","material","Toray T-700 carbon","The Sports Basement listing specifies an XDS carbon frame with Toray T-700; this frame was not inspected.","sb-frame","Frame"),
("fork","Fork","frameset","material","Toray T-700 carbon","The seller lists a Toray T-700 carbon fork.","sb-fork","Fork"),
("cockpit","Handlebar / stem","cockpit","listed_material","Branta carbon integrated","The seller lists a Branta carbon integrated handlebar and stem.","sb-cockpit","Handlebar / Stem"),
("seatpost","Seatpost","seatpost","listed_material","XDS carbon, aero profile","The seller lists an XDS carbon aero-profile seatpost.","sb-post","Seatpost"),
("rear_derailleur","Rear derailleur","drivetrain","model","Shimano 105 RD-R7100","The seller lists a Shimano 105 RD-R7100 rear derailleur.","sb-rd","Rear Derailleur"),
("front_derailleur","Front derailleur","drivetrain","model","Shimano 105 FD-R7100","The seller lists a Shimano 105 FD-R7100 front derailleur.","sb-fd","Front Derailleur"),
("shifters","Shifters","controls","model","Shimano 105 ST-R7120","The seller lists Shimano 105 ST-R7120 shifters.","sb-shifters","Shifters"),
("brakes","Brake calipers","brakes","model","Shimano 105 BR-R7170","The seller lists Shimano 105 BR-R7170 brakes.","sb-brakes","Brakes"),
("cassette","Cassette","drivetrain","model","CS-R9012, 12-speed, 11–34T; maker not specified","The seller lists CS-R9012, 12-speed, 11–34T and does not name a brand in this row.","sb-cassette","Cassette"),
("crankset","Crankset and power meter","drivetrain","listed_system","Branta alloy power-meter crankset","The seller lists a Branta alloy power-meter crankset; it does not name the spider model.","sb-crank","Crankset"),
("bottom_bracket","Bottom bracket","drivetrain","interface","BSA 24 mm","The seller lists BSA 24 mm without naming a bottom-bracket manufacturer.","sb-bb","Bottom Bracket"),
("rotors","Brake rotors","brakes","model","Shimano SM-RT70","The seller lists Shimano SM-RT70 rotors.","sb-rotors","Rotors"),
("chain","Chain","drivetrain","model","SUMC SX12","The seller lists a SUMC SX12 chain.","sb-chain","Chain"),
("wheelset","Wheelset","wheels","listed_system","Branta C45 Base carbon, stainless-steel spokes","The seller lists a Branta C45 Base carbon wheelset with stainless-steel spokes; hub/rim OEMs are not specified.","sb-wheel","Wheelset"),
("tires","Tires","tires","listed_model","Branta R332, 700×32C, 60 TPI","The seller lists R332 700×32C tires at 60 TPI; the tire OEM is not identified.","sb-tires","Tires"),
("saddle","Saddle","saddle","listed_model","Branta R302, steel rails","The seller lists a Branta R302 saddle with steel rails; the saddle OEM is not identified.","sb-saddle","Saddle")]
nodes=[{"id":"bike","label":"Owner’s mechanical RS7","kind":"product","category":"road_bike","claim_ids":[],"hotspot":{"x":50,"y":53}}]
xy={"frame":(50,43),"fork":(68,58),"cockpit":(73,35),"seatpost":(45,36),"rear_derailleur":(27,60),"front_derailleur":(51,58),"shifters":(71,39),"brakes":(67,59),"cassette":(25,61),"crankset":(46,61),"bottom_bracket":(46,61),"rotors":(67,59),"chain":(36,62),"wheelset":(21,60),"tires":(21,75),"saddle":(41,31)}
for nid,label,cat,pred,val,stmt,snap,row in components:
 nodes.append({"id":nid,"label":label,"kind":"component","category":cat,"claim_ids":[],"hotspot":{"x":xy[nid][0],"y":xy[nid][1]}})
 claim("sb-"+nid,nid,pred,val,stmt,"documented","published_build",[("sb",snap,"Components table → "+row+" row")])
# Five conflicting alternate published configurations; reciprocal links required.
for cid,nid,pred,val,stmt,snap,sb_id,source in [
("xlab-frame-grade","frame","material","Toray T800 carbon","Current X-LAB US specifications instead say T800 for the frame; this is a published-build conflict, not identification of the owner's frame.","xlab-frame","sb-frame","xlab"),
("xlab-cassette","cassette","model","Shimano 105 CS-R7101, 11–34T","Current X-LAB US specifications name CS-R7101 instead of the seller's CS-R9012.","xlab-cassette","sb-cassette","xlab"),
("xlab-chain","chain","model","Shimano CN-M7100","Current X-LAB US specifications name CN-M7100 instead of SUMC SX12.","xlab-chain","sb-chain","xlab"),
("xlab-tires","tires","listed_model","Branta R301 30C, 60 TPI","Current X-LAB US specifications name R301 30C instead of the seller's R332 700×32C.","xlab-tires","sb-tires","xlab"),
("catalog-wheel","wheelset","listed_variant","Branta C50 Base carbon","A 2026 Japan-market distributor catalog lists C50 Base; Sports Basement lists C45 Base. Market/build variation is unresolved.","catalog-wheel","sb-wheelset","catalog")]:
 claim(cid,nid,pred,val,stmt,"manufacturer_claim" if source in {"xlab","catalog"} else "documented","published_build" if source=="xlab" else "other_units",[(source,snap,{"xlab-frame-grade":"US RS7 specifications → Frame row","xlab-cassette":"US RS7 specifications → Cassette row","xlab-chain":"US RS7 specifications → Chain row","xlab-tires":"US RS7 specifications → Tires row","catalog-wheel":"2026 catalog → RS7 Wheelset row, printed page 7"}[cid])],conf=[sb_id])
 next(c for c in claims if c["id"]==sb_id)["conflicts_with"].append(cid)
claim("owner-purchase","bike","purchase_report","Mechanical RS7 purchased from Sports Basement Presidio","The owner reports: “mechanical. just bought it from sports basement presidio”. Physical parts and build paperwork have not been inspected.","owner_reported","owner_unit",[("owner","owner-text","Verbatim conversation statement")])
# Actors and contextual claims.
actors=[("xds","XDS / Shenzhen Xidesheng","company"),("xlab","X-LAB","brand"),("branta","Branta","component_brand"),("toray","Toray","material_brand"),("shimano","Shimano","component_brand"),("sumc","SUMC","component_maker"),("sports_basement","Sports Basement","retailer"),("xds_cambodia","XDS Bicycle (Cambodia) customs consignee","company_context")]
for i,l,c in actors:nodes.append({"id":i,"label":l,"kind":"actor","category":c,"claim_ids":[]})
claim("xlab-xds","xlab","brand_relationship","X-LAB identifies itself as XDS's in-house performance brand","An X-LAB-issued launch announcement identifies X-LAB as the in-house performance brand of XDS; this supports brand affiliation, not a detailed legal ownership structure.","manufacturer_claim","company_context",[("press","xlab-xds","X-LAB-issued announcement, opening paragraph")])
claim("branta-inhouse","branta","company_relationship","XDS describes Branta as in-house componentry","X-LAB describes Branta as XDS's in-house componentry; that brand relationship does not prove every Branta part is physically manufactured in-house.","manufacturer_claim","company_context",[("branta","branta-inhouse","Branta Advantage")])
claim("branta-systems","branta","product_scope","Branta names wheelsets, cranksets and integrated power-meter systems","X-LAB says Branta builds these systems; this does not identify the physical OEM of the RS7 tires or saddle.","manufacturer_claim","company_context",[("branta","branta-system","Art and Science of In-House Componentry")])
claim("xds-process","xds","manufacturing_capability","XDS says it molds, cures, aligns and tests frames in-house","XDS describes in-house frame processes; this company-level statement assigns no RS7 to any specific factory or line.","manufacturer_claim","company_context",[("tech","tech-process","Raw Materials to Finished Bikes")])
claim("gov-xds","xds","company_history","Government profile says Xidesheng was established in 1995","A 2021 Guangming District government profile says Xidesheng was established in 1995 and describes bicycle R&D, manufacturing, sales and service.","documented","company_context",[("gov","gov-established","Company profile para. 1; Chinese excerpt states established in 1995")])
claim("gov-carbon","xds","subsidiary","Government profile names Shenzhen Xidesheng Carbon Technology Co., Ltd.","The profile names a carbon-technology subsidiary; this is company context, not proof of the RS7 frame source plant.","documented","company_context",[("gov","gov-carbon","Company profile para. 2")])
claim("sumc-maker","sumc","company_activity","SUMC describes itself as specializing in bicycle-chain production","SUMC's company description says it specializes in bicycle-chain production; this is not a batch certificate for the chain on this RS7.","manufacturer_claim","company_context",[("sumc","sumc-maker","Company description")])
claim("sumc-sx12","sumc","product_family","SUMC lists SX12 in its product series","SUMC lists SX12; together with the retailer row this supports the model/brand association, not batch provenance.","manufacturer_claim","company_context",[("sumc","sumc-model","Product series → 12 Speed")])
claim("sumc-address","sumc","address_city","SUMC lists an address in Tangxia Town, Dongguan","This is a listed-address association, not a production-gate coordinate or proof this chain batch was made there.","manufacturer_claim","company_context",[("sumc","sumc-city","Contact / address")])
claim("power-dual","crankset","measurement","X-LAB says the Branta power meter measures both legs","This is a family-level manufacturer description, not a model-specific inspection of the installed crank.","manufacturer_claim","company_context",[("connect","conn-dual","Connectivity FAQ → sides measured")])
claim("power-ant","crankset","wireless_output","X-LAB says live power transmits through ANT+","This manufacturer support page describes power-meter family behavior, not a tested RS7 unit.","manufacturer_claim","company_context",[("connect","conn-ant","Connectivity FAQ → bike computers")])
claim("power-ble","crankset","bluetooth_behavior","Bluetooth supports X-LAB app functions; live power is not sent to third-party mobile apps","X-LAB describes app Bluetooth functions and says live power cannot currently be sent directly to third-party mobile apps over Bluetooth.","manufacturer_claim","company_context",[("connect","conn-ble","Connectivity FAQ → bike computers")])
claim("fcc-t901","xds","regulatory_filing","FCC mirror identifies XDS Spider Power Meter T901 and Shenzhen Xidesheng as applicant","This regulatory mirror establishes Xidesheng's applicant role for the T901 filing, not the electronics OEM.","documented","company_context",[("fcc","fcc-device","Filing title / equipment class"),("fcc","fcc-applicant","Applicant")])
claim("t901b-retail","crankset","related_replacement_part","Retailer lists Branta T901-B for 2× alloy cranks","A retailer names a Branta T901-B spider for alloy cranks; that is a family-level lead, not proof of the installed spider.","documented","other_units",[("rouleur","t901b","Product variant")])
claim("t901-family-inference","crankset","possible_model_family","RS7 power meter may be related to XDS T901 / Branta T901-B","Shared naming and alloy-crank application make the relationship plausible, but the RS7 listing does not identify T901-B or the FCC ID.","inferred","other_units",[("fcc","fcc-device","Filing title / equipment class"),("rouleur","t901b","Product variant")],prem=["fcc-t901","t901b-retail"])
claim("store-address","sports_basement","address","Sports Basement lists its Presidio address at 610 Old Mason Street, San Francisco","The retailer's location page lists the Presidio store address; purchase at this location is separately owner-reported.","documented","company_context",[("store","store-loc","Store heading/address")])
claim("customs-context","xds_cambodia","customs_record","2022 customs record names XDS Bicycle Cambodia as consignee for bicycle-parts cargo destined for Svay Rieng","The record is unrelated to this RS7 and does not establish the bicycle's movement or exact manufacture.","documented","company_context",[("customs","customs-party","Consignee; printed PDF p.1201 (zero-indexed P1200)"),("customs","customs-city","Address; printed PDF p.1201 (zero-indexed P1200)"),("customs","customs-goods","Goods description; printed PDF p.1201 (zero-indexed P1200)"),("customs","customs-destination","Final destination; printed PDF p.1201 (zero-indexed P1200)"),("customs","customs-transit","Cargo movement description; printed PDF p.1201 (zero-indexed P1200)")])
# Edges are statements of published fit, brand names, or company context, never physical transport.
edges=[]
for nid,*_ in components:edges.append({"id":nid+"-listed-on-bike","source":nid,"target":"bike","relationship":"listed_component","claim_ids":["sb-"+nid]})
for actor,nid in [("xds","frame"),("xds","fork"),("xds","seatpost"),("branta","cockpit"),("shimano","rear_derailleur"),("shimano","front_derailleur"),("shimano","shifters"),("shimano","brakes"),("branta","crankset"),("shimano","rotors"),("sumc","chain"),("branta","wheelset"),("branta","tires"),("branta","saddle")]:edges.append({"id":actor+"-"+nid,"source":actor,"target":nid,"relationship":"brand_named_in_published_spec","claim_ids":["sb-"+nid]})
edges += [
{"id":"xds-xlab","source":"xds","target":"xlab","relationship":"manufacturer_described_brand_relationship","claim_ids":["xlab-xds"]},
{"id":"xds-branta","source":"xds","target":"branta","relationship":"manufacturer_described_brand_relationship","claim_ids":["branta-inhouse"]},
{"id":"xds-frame-process","source":"xds","target":"frame","relationship":"company_process_context_only","claim_ids":["xds-process"]},
{"id":"sumc-address-chain","source":"sumc","target":"chain","relationship":"manufacturer_and_address_context","claim_ids":["sumc-maker","sumc-sx12","sumc-address"]},
{"id":"xds-cambodia-context","source":"xds","target":"xds_cambodia","relationship":"customs_record_context","claim_ids":["customs-context"]},
{"id":"purchase-location","source":"sports_basement","target":"bike","relationship":"owner_reported_purchase","claim_ids":["owner-purchase"]},
{"id":"fcc-pm-context","source":"xds","target":"crankset","relationship":"regulatory_context","claim_ids":["fcc-t901"]}]
places=[
{"id":"san-francisco","label":"San Francisco · Sports Basement Presidio","lat":37.7749,"lon":-122.4194,"precision":"city","coordinate_note":"Schematic city-center marker, not store geocode; store city/address is source-backed.","role":"owner_reported_retail_purchase","claim_ids":["owner-purchase","store-address"],"node_ids":["bike","sports_basement"]},
{"id":"shenzhen","label":"Shenzhen · Xidesheng company context","lat":22.5431,"lon":114.0579,"precision":"city","coordinate_note":"Schematic city-center marker, not a factory coordinate; company association source-backed.","role":"company_context","claim_ids":["gov-xds","gov-carbon","fcc-t901"],"node_ids":["xds"]},
{"id":"dongguan","label":"Dongguan · SUMC address context","lat":23.0207,"lon":113.7518,"precision":"city","coordinate_note":"Schematic city-center marker, not supplier gate; locality from SUMC indexed address excerpt.","role":"company_address_context","claim_ids":["sumc-address","sumc-maker","sumc-sx12"],"node_ids":["sumc"]},
{"id":"svay-rieng","label":"Svay Rieng · XDS Cambodia customs record","lat":11.0877,"lon":105.7993,"precision":"city","coordinate_note":"Schematic city-center marker, not factory coordinate; customs record names consignee/destination city only.","role":"customs_record_context","claim_ids":["customs-context"],"node_ids":["xds_cambodia"]}]
chapters=[
{"id":"carbon","title":"Carbon named, factory unassigned","node_ids":["frame","fork","seatpost","xds","toray"],"claim_ids":["sb-frame","sb-fork","sb-seatpost","xlab-frame-grade","xds-process","gov-xds","gov-carbon","xlab-xds"]},
{"id":"branta","title":"Branta systems and the hidden OEM boundary","node_ids":["cockpit","crankset","wheelset","tires","saddle","branta","xds"],"claim_ids":["sb-cockpit","sb-crankset","sb-wheelset","sb-tires","sb-saddle","branta-inhouse","branta-systems","power-dual","power-ant","power-ble","fcc-t901","t901b-retail","t901-family-inference"]},
{"id":"mechanical-drive","title":"Mechanical 105, with moving specifications","node_ids":["rear_derailleur","front_derailleur","shifters","brakes","cassette","bottom_bracket","rotors","chain","shimano","sumc"],"claim_ids":["sb-rear_derailleur","sb-front_derailleur","sb-shifters","sb-brakes","sb-cassette","sb-bottom_bracket","sb-rotors","sb-chain","xlab-cassette","xlab-chain","sumc-maker","sumc-sx12","sumc-address"]},
{"id":"variants","title":"Published RS7 builds disagree","node_ids":["bike","frame","cassette","chain","wheelset","tires"],"claim_ids":["sb-frame","xlab-frame-grade","sb-cassette","xlab-cassette","sb-chain","xlab-chain","sb-wheelset","catalog-wheel","sb-tires","xlab-tires"]},
{"id":"places","title":"Known places, open journey","node_ids":["bike","sports_basement","xds","sumc","xds_cambodia"],"claim_ids":["owner-purchase","store-address","gov-xds","sumc-address","customs-context"]}]
gaps=[
("physical-build","What is on this exact bicycle?","Published listing is only a baseline; serial, part markings, invoice/build sheet, and physical inspection are absent.",["bike","frame","fork","cassette","chain","wheelset","tires","crankset"]),
("frame-plant","Exact frame factory and line","Company process claims do not assign this frame to a country, factory, line, or production batch.",["frame","xds"]),
("fiber-batch","Toray fiber batch and origin","Fiber lot, full grade suffix, resin, supplier invoice, and plant are not identified.",["frame","fork","toray"]),
("wheel-oem","C45 wheel hubs and rim supply","Hub OEM, bearings, rim plant, layup, nipples, assembly site, and reason for C45/C50 variation are unresolved.",["wheelset","branta"]),
("tire-oem","R332 tire manufacturer","Retail listing provides model, size and TPI, but not the physical tire OEM or rubber/casing suppliers.",["tires","branta"]),
("saddle-oem","R302 saddle manufacturer and material","Shell, cover, padding, rail alloy, and physical saddle OEM are not established.",["saddle","branta"]),
("pm-electronics","Power-meter electronics OEM","Filing shows Xidesheng applicant responsibility for T901; no electronics fabricator, sensor, radio, microcontroller, battery, or Find My implementation supplier is identified.",["crankset","xds"]),
("assembly-route","Parts flow, factory assembly, export, and store setup","No evidence links this RS7 to supplier shipments, a factory, port, warehouse, carrier, or store work order. Company/cargo context is not this bike's route.",["bike","xds","sumc","sports_basement","xds_cambodia"])]
gaps=[{"id":i,"title":t,"description":d,"node_ids":n} for i,t,d,n in gaps]
for n in nodes:n["claim_ids"]=node_claims.get(n["id"],[])
bundle={"schema_version":"1.0","id":"xlab-rs7","title":"X-LAB RS7","subtitle":"Mechanical · Sports Basement Presidio","researched_at":CAPTURED_AT,"product_scope":"Sports Basement published mechanical RS7 build cross-checked with current X-LAB US specifications and a 2026 Japan-market catalog; owner's parts not inspected.","sources":sources,"snapshots":snapshots,"nodes":nodes,"claims":claims,"edges":edges,"places":places,"chapters":chapters,"gaps":gaps}
product=ROOT/"data/products/xlab-rs7.json";product.parent.mkdir(parents=True,exist_ok=True);product.write_text(json.dumps(bundle,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
out=ROOT/"data/snapshots/xlab-rs7";out.mkdir(parents=True,exist_ok=True)
keep={s["id"] for s in snapshots}
for stale in out.glob("*.json"):
 if stale.stem not in keep:stale.unlink()
for s in snapshots:(out/(s["id"]+".json")).write_text(json.dumps(s,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(f"wrote {product}: {len(nodes)} nodes, {len(claims)} claims, {len(snapshots)} short excerpts")
